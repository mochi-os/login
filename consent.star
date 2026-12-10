# Copyright © 2026 Mochisoft OÜ
# SPDX-License-Identifier: AGPL-3.0-only
# This file is part of Mochi, licensed under the GNU AGPL v3 with the
# Mochi Application Interface Exception - see license.txt and license-exception.md.

# The consent page for another app signing in to one of the user's hosted
# accounts (the federation plan, phase 11): which app is asking, for which
# account and with what access, and where posts made from the app land when
# it asks to write and the account has no home feed yet (decision 42). Core
# holds the request and spends it on approval or refusal; only this app may
# answer, under the restricted oauth/consent permission.

# The networks whose apps' posts land in the account's home feed: a Mastodon
# app's statuses and a Bluesky app's posts. A Matrix client writes to rooms.
HOME_NETWORKS = ["fediverse", "bluesky"]

# Why mochi.oauth.grant refused a sign-in, as the status and label the page is
# answered: an account the request may not sign in to, one taken down, a feed
# that is not one, a home feed not saved.
CONSENT_REFUSALS = {
    "account": (404, "errors.account_not_found"),
    "down": (403, "errors.account_taken_down"),
    "feed": (400, "errors.feed_not_found"),
    "home": (500, "errors.home_not_saved"),
}

def consent_homed(request):
    """Whether the client's posts land in a feed: it asks to post, on a
    network whose posts do. A core from before "posts" answers "writes"
    alone."""
    return bool(request.get("posts", request.get("writes"))) and request.get("network") in HOME_NETWORKS

def action_oauth_consent_request(a):
    """The request named: the client, the network, the scopes, the user's
    hosted accounts on that network with their home feeds, and the user's own
    public feeds to choose a home feed from."""
    if not a.user:
        a.error.label(401, "errors.not_logged_in")
        return
    id = a.input("request", "")
    if not id:
        a.error.label(400, "errors.request_is_required")
        return
    request = mochi.oauth.request(id)
    if not request:
        a.error.label(404, "errors.request_not_found")
        return
    request["feed"] = consent_homed(request)
    a.json({"request": request, "feeds": consent_feeds()})

def consent_feeds():
    """The user's own public feeds, which a home feed is chosen from."""
    feeds = []
    for feed in mochi.service.call("feeds", "list") or []:
        if feed.get("privacy") == "public":
            feeds.append({"id": feed["id"], "name": feed["name"]})
    return feeds

def action_oauth_consent_approve(a):
    """Approve the request for one account. Where the client asks to write and
    the account has no home feed, the user names an existing public feed or
    has one made, named after the account. Answers where the browser goes."""
    if not a.user:
        a.error.label(401, "errors.not_logged_in")
        return
    id = a.input("request", "")
    account = a.input("account", "")
    if not id:
        a.error.label(400, "errors.request_is_required")
        return
    if not account:
        a.error.label(400, "errors.account_is_required")
        return
    request = mochi.oauth.request(id)
    if not request:
        a.error.label(404, "errors.request_not_found")
        return
    chosen = None
    for candidate in request.get("accounts", []):
        if candidate.get("id") == account:
            chosen = candidate
    if not chosen:
        a.error.label(404, "errors.account_not_found")
        return
    # A home feed is chosen once, for an account with none, and only from
    # the user's own public feeds the request offered.
    homing = consent_homed(request) and not chosen.get("home")
    feed = a.input("feed", "") if homing else ""
    if feed and feed not in [f["id"] for f in consent_feeds()]:
        a.error.label(400, "errors.feed_not_found")
        return
    made = None
    if homing and not feed:
        if a.input("create", "") != "true":
            a.error.label(400, "errors.feed_is_required")
            return
        made = mochi.service.call("feeds", "create", chosen.get("name") or chosen.get("identifier"), "public", account)
        if not made:
            a.error.label(500, "errors.feed_not_created")
            return
        feed = made["id"]
    # A core from before mochi.oauth.grant raises where grant answers why it
    # refused, so a feed made for a refusal stays there.
    grant = mochi.oauth.grant if hasattr(mochi.oauth, "grant") else mochi.oauth.approve
    result = grant(id, account, feed=feed)
    if not result or result.get("error"):
        # The request went while the feed was made for it, or the sign-in was
        # refused: the feed goes too, rather than stay public and listed with
        # nothing posting to it. A feed the user chose stays.
        if made:
            mochi.service.call("feeds", "delete", made["id"])
        if not result:
            a.error.label(404, "errors.request_not_found")
            return
        status, key = CONSENT_REFUSALS.get(result["error"], (500, "errors.approval_failed"))
        a.error.label(status, key)
        return
    a.json(result)

def action_oauth_consent_refuse(a):
    """Refuse the request. Answers where the browser goes."""
    if not a.user:
        a.error.label(401, "errors.not_logged_in")
        return
    id = a.input("request", "")
    if not id:
        a.error.label(400, "errors.request_is_required")
        return
    result = mochi.oauth.refuse(id)
    if not result:
        a.error.label(404, "errors.request_not_found")
        return
    a.json(result)
