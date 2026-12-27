import numpy as np

from omega_tracker.retarget import resample


def test_policy_rate_preserves_last_pose():
    # 829 / 50 * 50 rounds down when floored, losing the last frame.
    qpos = np.zeros((830, 7))
    qpos[:, 0] = np.arange(len(qpos))
    qpos[:, 3] = 1
    np.testing.assert_array_equal(resample(qpos, 50), qpos)
