import argparse
import hashlib
import json
import sys
import zipfile
import re
from pathlib import Path
import mujoco as mj
import torch

parser = argparse.ArgumentParser()
for key in ("archives", "assets", "output", "playground"):
    parser.add_argument(key, type=Path)
args = parser.parse_args()
release = Path(__file__).resolve().parents[3] / "pretrained/courses-20261107"
sys.path.insert(0, str(release))
sys.path.insert(0, str(args.playground / "pages/tools/patrol"))
from runtime.load import load
from public_course import compile_scene

hashes = {
    f: h
    for h, f in (
        row.split() for row in (release / "SHA256SUMS").read_text().splitlines()
    )
}
for item in json.loads((release / "catalog.json").read_text()):
    body = item["robot"]
    key = item["course"][0]
    f = args.archives / item["archive"]
    dest = args.output / body
    dest.mkdir(parents=True, exist_ok=True)
    target = dest / (key + ".onnx")
    if not f.exists() or hashlib.sha256(f.read_bytes()).hexdigest() != hashes[f.name]:
        raise ValueError("Missing or incomplete archive " + f.name)
    print("export", body, key)
    bundle = args.archives / f.stem
    with zipfile.ZipFile(f) as archive:
        for name in ["metadata.json", "weights.pt", "robot_config.json"]:
            archive.extract(f.stem + "/" + name, args.archives)
    xml = args.assets / body / "robot.xml"
    actor, _, meta = load(bundle, xml)
    if (
        meta["checkpoint_sha256"] != item["checkpoint_sha256"]
        or meta["iteration"] != item["iteration"]
    ):
        raise ValueError("Wrong checkpoint " + f.name)
    cfg = json.loads((bundle / "robot_config.json").read_text())
    names = meta["joint_names"]
    scene, scale = compile_scene(xml, cfg, names, dict(racks=[]))
    m = mj.MjModel.from_xml_string(scene)
    ids = [m.joint(n).id for n in names]
    default = [
        next((v for p, v in cfg["default_pose"].items() if re.fullmatch(p, n)), 0.0)
        for n in names
    ]
    dim = actor.layout.dim
    settings = dict(
        body=body,
        actor=target.name,
        gait="gait.f32",
        physics="robot.xml",
        origin=[0, 0],
        basis=[[1, 0], [0, 1]],
        route=[],
        racks=[],
        qids=m.jnt_qposadr[ids].tolist(),
        vids=m.jnt_dofadr[ids].tolist(),
        default=default,
        scale=scale,
        dim=dim,
        head=1,
        eyeOffset=[0, 0, 0],
        bodyNames=[m.body(i).name for i in range(m.nbody)],
        checkpoint=meta["checkpoint_sha256"],
        iteration=meta["iteration"],
        course=key,
        joints=names,
        tracked=meta["body_names"],
    )
    if body in ("sih2300", "h2"):
        settings.update(visual="robot.glb", zUp=True)
    if (dest / "robot.xml").exists() and (dest / "robot.xml").read_text() != scene:
        raise ValueError("Different physics " + body)
    (dest / "robot.xml").write_text(scene)
    (dest / (key + ".json")).write_text(json.dumps(settings))
    h = torch.zeros(1, 10, actor.layout.obs_dim)
    g = torch.zeros(1, 11, dim)
    g[:, :, 3] = 1
    with torch.inference_mode():
        torch.onnx.export(
            actor,
            (h, g),
            str(target.with_suffix(".tmp")),
            input_names=["history", "goals"],
            output_names=["action"],
            opset_version=17,
            dynamo=False,
        )
    target.with_suffix(".tmp").replace(target)
