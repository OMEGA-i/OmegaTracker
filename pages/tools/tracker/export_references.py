"""Export validated UMR motions against the browser policy layout."""
import argparse
import json
from pathlib import Path

import numpy as np


def export(root, courses, output):
    entries = {}
    output.mkdir(parents=True, exist_ok=True)
    for folder, dataset in [("umr", "BONES-SEED"), ("lafan_umr", "LaFAN")]:
        for path in sorted((root / folder).glob("*/*/motion/motion.npz")):
            body = path.parents[2].name
            clip = path.parents[1].name
            meta = path.with_name("metadata.json")
            if not meta.exists():
                continue
            if json.loads(meta.read_text())["retargeter"] != "UMR":
                raise ValueError(path)
            cfg = json.loads((courses / body / "a.json").read_text())
            with np.load(path) as data:
                state = data["state"].astype("<f4")
                if not (
                    data["fps"] == 50 and state.ndim == 2 and len(state) >= 12
                    and state.shape[1] == cfg["dim"] and np.isfinite(state).all()
                    and data["joint_names"].tolist() == cfg["joints"]
                    and data["body_names"].tolist() == cfg["tracked"]
                ):
                    raise ValueError(f"Unexpected motion layout: {path}")
            file = f"{dataset}-{clip}.f32"
            dest = output / body / file
            dest.parent.mkdir(exist_ok=True)
            dest.with_suffix(".tmp").write_bytes(state.tobytes())
            dest.with_suffix(".tmp").replace(dest)
            item = entries.setdefault(file, dict(
                dataset=dataset, label=clip.replace("_", " "), file=file,
                retargeter="UMR", bodies=[],
            ))
            item["bodies"].append(body)
    if not entries:
        raise ValueError("No validated motions")
    index = output / "index.json"
    temp = index.with_suffix(".tmp")
    temp.write_text(json.dumps(list(entries.values()), indent=2))
    temp.replace(index)
    print(sum(len(e["bodies"]) for e in entries.values()), "references")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("root", type=Path)
    parser.add_argument("courses", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    export(args.root, args.courses, args.output)
