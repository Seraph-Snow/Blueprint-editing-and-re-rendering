"""
Auto-Layout Engine
==================
When the AI modifies a house (adds rooms, resizes rooms), the new/changed
rooms won't have x,z coordinates. This module assigns them automatically.

Input:  List of rooms with width + depth (no x,z)
Output: Same rooms with x,z coordinates assigned, no overlaps

Algorithm: Row-based packing (shelf algorithm)
  - Sort rooms by depth descending (tallest first)
  - Place rooms left-to-right in rows
  - When a row is full, start a new row below the current one
"""


def pack_rooms(rooms: list[dict], max_width_ft: float = 60.0) -> list[dict]:
    """
    Assign x,z coordinates to rooms using row packing.

    Input:  rooms        — list of room dicts with 'width' and 'depth' keys
                           x,z do NOT need to be present
            max_width_ft — maximum house width before starting a new row (feet)

    Output: same rooms list with x,z added/updated

    Example:
      Input:  [
        {"name": "Living Room", "width": 18, "depth": 22},
        {"name": "Kitchen",     "width": 14, "depth": 12},
        {"name": "Garage",      "width": 20, "depth": 22},
      ]

      Output: [
        {"name": "Garage",      "width": 20, "depth": 22, "x": 0,  "z": 0},
        {"name": "Living Room", "width": 18, "depth": 22, "x": 20, "z": 0},
        {"name": "Kitchen",     "width": 14, "depth": 12, "x": 38, "z": 0},
      ]
    """
    if not rooms:
        return rooms

    # Sort by depth descending (tallest rooms anchor the row height)
    sorted_rooms = sorted(rooms, key=lambda r: r["depth"], reverse=True)

    result = []
    current_x    = 0.0
    current_z    = 0.0
    row_height   = 0.0  # tallest room depth in current row

    for room in sorted_rooms:
        w = room["width"]
        d = room["depth"]

        # If room doesn't fit in current row → start new row
        if current_x + w > max_width_ft and current_x > 0:
            current_z += row_height
            current_x  = 0.0
            row_height = 0.0

        # Place room
        result.append({
            **room,
            "x": round(current_x, 2),
            "z": round(current_z, 2),
        })

        current_x  += w
        row_height  = max(row_height, d)

    return result


def repack_floor(floor: dict, max_width_ft: float = 60.0) -> dict:
    """
    Re-run layout packing on a single floor's rooms.

    Input:  floor       — floor dict with "rooms" list
            max_width_ft — house width constraint

    Output: floor dict with updated room coordinates
    """
    repacked_rooms = pack_rooms(floor["rooms"], max_width_ft)
    return {**floor, "rooms": repacked_rooms}


def repack_modified_house(house: dict) -> dict:
    """
    Re-run layout packing on entire house after AI modification.

    Input:  house — full house JSON dict (from ingest.py output)
    Output: house with all room coordinates updated

    When to use:
      - After AI adds a new room (no x,z assigned)
      - After AI resizes a room significantly
      - After AI removes a room (gaps need filling)
    """
    max_width = house.get("house_width_ft", 60.0)
    new_floors = [repack_floor(f, max_width) for f in house["floors"]]
    return {**house, "floors": new_floors}


def needs_repacking(house: dict) -> bool:
    """
    Check if any room is missing coordinates.
    Returns True if repacking is needed.
    """
    for floor in house.get("floors", []):
        for room in floor.get("rooms", []):
            if "x" not in room or "z" not in room:
                return True
    return False


# ─────────────────────────────────────────────────────────────────────────────
# Quick test
# ─────────────────────────────────────────────────────────────────────────────

if __name__ == "__main__":
    import json

    test_rooms = [
        {"name": "Living Room", "width": 18, "depth": 22, "height": 9},
        {"name": "Kitchen",     "width": 14, "depth": 12, "height": 9},
        {"name": "Garage",      "width": 20, "depth": 22, "height": 9},
        {"name": "Bathroom",    "width": 8,  "depth": 10, "height": 9},
        {"name": "Bedroom 1",   "width": 14, "depth": 16, "height": 9},
        {"name": "Bedroom 2",   "width": 12, "depth": 14, "height": 9},
    ]

    packed = pack_rooms(test_rooms, max_width_ft=52)
    print("Packed room layout:")
    for r in packed:
        print(f"  {r['name']:15s}  x={r['x']:5.1f}  z={r['z']:5.1f}  "
              f"w={r['width']:5.1f}  d={r['depth']:5.1f}")
