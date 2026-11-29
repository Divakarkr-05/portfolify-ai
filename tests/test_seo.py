"""Google Search readiness: metadata, canonicals, robots, sitemap, privacy states."""
import json
import re

from test_api import client, publish, PORTFOLIO  # noqa: F401  (fixture reused)


def _data(**extra):
    data = {
        "profile": {
            "name": "Meera Iyer",
            "title": "Backend Engineer",
            "intro": "I build reliable APIs.",
            "about": "Backend engineer working on payments infrastructure and distributed systems.",
            "email": "meera@example.com",
            "links": [{"label": "GitHub", "url": "https://github.com/meera"}],
        },
        "skills": [{"name": "Python"}, {"name": "PostgreSQL"}],
        "projects": [{"name": "Ledger API", "description": "Double-entry ledger service."}],
    }
    data.update(extra)
    return data


def test_public_page_has_complete_search_metadata(client):
    publish(client, slug="meera-iyer-ab12", data=_data())
    html = client.get("/p/meera-iyer-ab12").text
    assert "<title>Meera Iyer — Backend Engineer</title>" in html
    assert '<meta name="description" content="Backend engineer working on payments' in html
    assert '<link rel="canonical" href="http://testserver/p/meera-iyer-ab12">' in html
    assert '<meta name="robots" content="index,follow,max-image-preview:large">' in html
    assert '<meta property="og:type" content="profile">' in html
    assert 'property="og:image"' in html and "1200" in html and "630" in html
    assert '<meta name="twitter:card" content="summary_large_image">' in html
    ld = re.search(r'<script type="application/ld\+json">(.*?)</script>', html).group(1)
    person = json.loads(ld)
    assert person["@type"] == "Person" and person["name"] == "Meera Iyer"
    assert person["sameAs"] == ["https://github.com/meera"]
    assert "Python" in person["knowsAbout"]


def test_page_has_crawlable_semantic_html(client):
    publish(client, slug="meera-iyer-ab12", data=_data())
    html = client.get("/p/meera-iyer-ab12").text
    assert html.count("<h1") == 1
    assert '<main id="top"' in html and "<header" in html and "<nav" in html
    assert '<section id="projects"' in html
    assert "<h3>Ledger API</h3>" in html
    # content must exist without JavaScript
    assert "Double-entry ledger service." in html
    assert 'href="#projects"' in html


def test_custom_seo_fields_override_generated_values(client):
    data = _data(seo={"title": "Meera Iyer — Payments APIs", "description": "Custom snippet written by the owner.", "index": True})
    publish(client, slug="meera-iyer-ab12", data=data)
    html = client.get("/p/meera-iyer-ab12").text
    assert "<title>Meera Iyer — Payments APIs</title>" in html
    assert "Custom snippet written by the owner." in html


def test_index_toggle_sets_noindex_and_excludes_sitemap(client):
    data = _data(seo={"index": False})
    publish(client, slug="meera-iyer-ab12", data=data)
    html = client.get("/p/meera-iyer-ab12").text
    assert '<meta name="robots" content="noindex,follow">' in html
    sitemap = client.get("/sitemap.xml").text
    assert "/p/meera-iyer-ab12" not in sitemap


def test_sitemap_is_absolute_and_lists_only_published(client):
    publish(client, slug="meera-iyer-ab12", data=_data())
    sitemap = client.get("/sitemap.xml").text
    assert sitemap.startswith('<?xml version="1.0" encoding="UTF-8"?>')
    assert "<loc>http://testserver/p/meera-iyer-ab12</loc>" in sitemap
    assert "<lastmod>" in sitemap
    assert "<loc>http://testserver/</loc>" in sitemap


def test_unpublished_page_is_410_noindex_and_leaves_sitemap(client):
    key = publish(client, slug="meera-iyer-ab12", data=_data()).json()["editKey"]
    assert client.post("/api/unpublish", json={"slug": "meera-iyer-ab12", "editKey": key}).status_code == 200
    page = client.get("/p/meera-iyer-ab12")
    assert page.status_code == 410
    assert "noindex" in page.text
    assert "/p/meera-iyer-ab12" not in client.get("/sitemap.xml").text


def test_delete_requires_key_and_removes_public_page(client):
    key = publish(client, slug="meera-iyer-ab12", data=_data()).json()["editKey"]
    assert client.post("/api/delete", json={"slug": "meera-iyer-ab12", "editKey": "wrong"}).status_code == 403
    assert client.post("/api/delete", json={"slug": "meera-iyer-ab12", "editKey": key}).status_code == 200
    assert client.get("/p/meera-iyer-ab12").status_code == 404
    assert client.get("/api/published/meera-iyer-ab12").status_code == 404
    assert "/p/meera-iyer-ab12" not in client.get("/sitemap.xml").text


def test_robots_txt_allows_public_and_blocks_app(client):
    text = client.get("/robots.txt").text
    assert text.startswith("User-agent: *")
    assert "Allow: /" in text
    assert "Allow: /api/og" in text
    for private in ("/api/", "/app/", "/preview/"):
        assert f"Disallow: {private}" in text
    assert "Sitemap: http://testserver/sitemap.xml" in text


def test_direct_client_routes_redirect_to_hash_routes(client):
    home = client.get("/")
    assert home.status_code == 200
    assert '<link rel="canonical" href="http://testserver/">' in home.text
    app = client.get("/app/dashboard", follow_redirects=False)
    assert app.status_code == 307
    assert app.headers["location"].endswith("/#/app/dashboard")
    preview = client.get("/preview/minimal-dark", follow_redirects=False)
    assert preview.status_code == 307
    assert preview.headers["location"].endswith("/#/preview/minimal-dark")


def test_unknown_paths_return_a_real_404(client):
    page = client.get("/definitely-not-a-route")
    assert page.status_code == 404
    assert "This page moved on." in page.text
    assert "noindex" in page.text


def test_not_found_page_is_noindex(client):
    page = client.get("/p/never-published-xyz")
    assert page.status_code == 404
    assert "noindex" in page.text


def test_seo_status_is_public_and_contains_no_edit_keys(client):
    key = publish(client, slug="meera-iyer-ab12", data=_data()).json()["editKey"]
    body = client.get("/api/seo/status").json()
    assert body["published"][0]["slug"] == "meera-iyer-ab12"
    assert body["published"][0]["indexable"] is True
    assert body["sitemapUrl"].endswith("/sitemap.xml")
    assert key not in json.dumps(body)
