#!/usr/bin/env python3
"""Write the public agenda of a meeting, and nothing about what happened at it.

The clerk's record (scripts/snapshot-official.py) holds both the agenda and the outcome: votes,
results, movers and seconders. Take One is tested blind, so the pipeline may read only what was
public before the meeting. This script copies the agenda lines out of a snapshot and drops
everything else. It prints counts only.

Kept: each agenda line's id, its position, its agenda number, its file number, its title, and
the kind of matter. Lines the clerk added while writing the minutes (they have no agenda
position) are dropped, because they describe what happened.

Usage: python3 scripts/agenda-only.py <snapshot.json> <out.json>
"""
import json
import sys


def clean(text):
    return " ".join((text or "").split())


def main():
    if len(sys.argv) != 3:
        print(__doc__)
        return 2
    with open(sys.argv[1], encoding="utf-8") as handle:
        snapshot = json.load(handle)
    event = snapshot["event"]
    lines = []
    for item in snapshot["items"]:
        position = item.get("EventItemAgendaSequence")
        if position is None:
            continue
        lines.append(
            {
                "id": str(item["EventItemId"]),
                "order": position,
                "agendaNumber": clean(item.get("EventItemAgendaNumber")) or None,
                "fileNumber": clean(item.get("EventItemMatterFile")) or None,
                "title": clean(item.get("EventItemTitle")),
                "matterType": clean(item.get("EventItemMatterType")) or None,
            }
        )
    lines.sort(key=lambda line: line["order"])
    out = {
        "client": snapshot["client"],
        "eventId": event["EventId"],
        "date": (event.get("EventDate") or "")[:10],
        "body": clean(event.get("EventBodyName")),
        "mediaId": event.get("EventMedia"),
        # The clerk's public page for the meeting. A link, not an outcome.
        "sourceUrl": event.get("EventInSiteURL"),
        "lines": lines,
    }
    with open(sys.argv[2], "w", encoding="utf-8") as handle:
        json.dump(out, handle, ensure_ascii=False, indent=1)
    with_file = sum(1 for line in lines if line["fileNumber"])
    print(f"{out['client']}-{out['eventId']} {out['date']}: {len(lines)} agenda lines, {with_file} with a file number -> {sys.argv[2]}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
