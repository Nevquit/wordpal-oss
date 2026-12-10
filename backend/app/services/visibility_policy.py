"""可见性策略：个人主页与教材列表的可见性判断。

本期支持 public（所有人可见）与 private（仅自己可见）。
好友档为后续扩展：判断函数已接收 viewer_id 参数，好友模块接入后
只需在此增加分支，调用方与数据结构均不改。
"""


def can_view_profile(owner_id: str, viewer_id: str | None, visibility: str, is_friend: bool = False) -> bool:
    """判断 viewer 是否可查看 owner 的主页。

    is_friend 由后续好友模块传入，本期恒为 False（默认参数）。
    """
    if visibility == "public":
        return True
    if visibility == "private":
        return viewer_id == owner_id
    if visibility == "friends":
        # 后续好友模块接入后由调用方传入 is_friend=True；本期默认不支持。
        return bool(is_friend) and viewer_id is not None
    return False
