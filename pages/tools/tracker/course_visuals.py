"""Build link-local visuals from the released H2 mesh and SIH2300 primitives."""

from pathlib import Path
import sys
import mujoco as mj
import numpy as np
import trimesh
from scipy.spatial.transform import Rotation


def visual(xml, dest):
    m = mj.MjModel.from_xml_path(str(xml))
    scene = trimesh.Scene()
    h2 = xml.parent.name == "h2"
    for b in range(1, m.nbody):
        name = m.body(b).name
        parts = []
        for i in np.where(m.geom_bodyid == b)[0]:
            if h2 and m.geom_group[i] != 1:
                continue  # Only the authored display meshes belong in the H2 GLB.
            g = m.geom(i)
            kind = int(m.geom_type[i])
            size = g.size
            if kind == 7:
                if m.geom_group[i] != 1:
                    continue
                k = m.geom_dataid[i]
                v = m.mesh_vertadr[k]
                f = m.mesh_faceadr[k]
                obj = trimesh.Trimesh(
                    m.mesh_vert[v : v + m.mesh_vertnum[k]],
                    m.mesh_face[f : f + m.mesh_facenum[k]],
                )
            elif kind == 2:
                obj = trimesh.creation.icosphere(subdivisions=3, radius=size[0])
            elif kind == 3:
                obj = trimesh.creation.capsule(height=2 * size[1], radius=size[0])
            elif kind == 6:
                obj = trimesh.creation.box(extents=2 * size)
            else:
                continue
            mat = np.eye(4)
            mat[:3, :3] = Rotation.from_quat(g.quat[[1, 2, 3, 0]]).as_matrix()
            mat[:3, 3] = g.pos
            parts.append(obj.apply_transform(mat))
        if parts:
            obj = trimesh.util.concatenate(parts)
            if h2:
                # Map the two MJCF gray levels to the studio shell and accent finishes.
                visual_ids = np.flatnonzero((m.geom_bodyid == b) & (m.geom_group == 1))
                dark = m.geom_rgba[visual_ids, :3].mean() < 0.55
            else:
                dark = any(word in name.lower() for word in (
                    "ankle", "neck", "arm_yaw", "wrist", "hip_yaw",
                    "foot", "spine1", "toe", "head",
                ))
            obj.visual = trimesh.visual.TextureVisuals(
                material=trimesh.visual.material.PBRMaterial(
                    baseColorFactor=[35, 49, 65, 255] if dark else [225, 232, 241, 255]
                )
            )
            scene.add_geometry(obj, node_name=name, geom_name=name + "_mesh")
        else:
            scene.graph.update(frame_to=name, matrix=np.eye(4))
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(scene.export(file_type="glb"))
    print(dest, len(scene.geometry))


if __name__ == "__main__":
    for body in ["h2", "sih2300"]:
        visual(
            Path(sys.argv[1]) / body / "robot.xml",
            Path(sys.argv[2]) / body / "robot.glb",
        )
