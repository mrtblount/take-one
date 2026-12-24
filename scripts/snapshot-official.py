#!/usr/bin/env python3
"""Save a city clerk's official record of a meeting from the public Legistar API.

For each meeting: the event, every agenda item, and every member's recorded vote on each
item that was voted on. These snapshots are the answer key that Take One is scored against,
and the roster and tally checks read them too.

Usage: python3 scripts/snapshot-official.py <out-dir> <client>:<eventId> [<client>:<eventId> ...]

Read-only requests to a public-records API. No key is needed. A browser-style User-Agent is
sent because the API refuses the default one.
"""
import concurrent.futures
import json
import os
import sys
import time
import urllib.request

UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"
BASE = "https://webapi.legistar.com/v1/"


def get(path, retries=3):
    for attempt in range(retries + 1):
        try:
            req = urllib.request.Request(BASE + path, headers={"User-Agent": UA, "Accept": "application/json"})
            with urllib.request.urlopen(req, timeout=40) as resp:
                return json.loads(resp.read().decode("utf-8", "replace"))
        except Exception as exc:  # noqa: BLE001
            if attempt == retries:
                raise RuntimeError(f"{path}: {exc}") from exc
            time.sleep(2 * (attempt + 1))


def snapshot(client, event_id):
    event = get(f"{client}/events/{event_id}")
    items = get(f"{client}/events/{event_id}/eventitems?AgendaNote=1&MinutesNote=1&Attachments=0")
    voted = [it for it in items if it.get("EventItemPassedFlag") is not None or it.get("EventItemRollCallFlag")]
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        votes = list(pool.map(lambda it: get(f"{client}/eventitems/{it['EventItemId']}/votes"), voted))
    by_item = {str(it["EventItemId"]): vs for it, vs in zip(voted, votes) if vs}
    return {
        "source": "Legistar public Web API, https://webapi.legistar.com/v1/" + client,
        "fetchedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "client": client,
        "event": event,
        "items": items,
        "votesByEventItemId": by_item,
    }


def main():
    out_dir, specs = sys.argv[1], sys.argv[2:]
    os.makedirs(out_dir, exist_ok=True)
    for spec in specs:
        client, event_id = spec.split(":")
        snap = snapshot(client, int(event_id))
        path = os.path.join(out_dir, f"{client}-{event_id}.json")
        with open(path, "w", encoding="utf-8") as fh:
            json.dump(snap, fh, indent=1, ensure_ascii=False)
        items = snap["items"]
        voted = snap["votesByEventItemId"]
        split = sum(1 for vs in voted.values() if len({v.get("VoteValueName") for v in vs}) > 1)
        print(
            f"{client}:{event_id} {str(snap['event'].get('EventDate'))[:10]} {snap['event'].get('EventBodyName')}: "
            f"{len(items)} items, {len(voted)} with recorded votes, {split} not unanimous -> {path}",
            flush=True,
        )


if __name__ == "__main__":
    main()
