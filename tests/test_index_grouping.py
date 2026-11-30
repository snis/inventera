"""Tests for Location / Store grouping toggle on the main inventory page."""

import re

import pytest

from app import create_app
from app.extensions import db
from app.models.item import Item, Location, Store, Unit


@pytest.fixture()
def app():
    test_app = create_app(
        {
            "TESTING": True,
            "WTF_CSRF_ENABLED": False,
            "SQLALCHEMY_DATABASE_URI": "sqlite:///:memory:",
            "ENFORCE_INGRESS_PROXY": False,
        }
    )
    with test_app.app_context():
        db.create_all()
        yield test_app
        db.session.remove()
        db.drop_all()


@pytest.fixture()
def client(app):
    return app.test_client()


def _seed_items(app):
    with app.app_context():
        u = Unit(name="st")
        loc_kitchen = Location(name="Kök")
        loc_bathroom = Location(name="Badrum")
        store_ica = Store(name="ICA")
        store_apotek = Store(name="Apoteket")
        db.session.add_all([u, loc_kitchen, loc_bathroom, store_ica, store_apotek])
        db.session.flush()

        db.session.add_all(
            [
                Item(
                    name="Diskmedel",
                    quantity=2,
                    alert_quantity=1,
                    unit="st",
                    unit_id=u.id,
                    location="Kök",
                    location_id=loc_kitchen.id,
                    store="ICA",
                    store_id=store_ica.id,
                    is_visible=True,
                ),
                Item(
                    name="Plåster",
                    quantity=3,
                    alert_quantity=1,
                    unit="st",
                    unit_id=u.id,
                    location="Badrum",
                    location_id=loc_bathroom.id,
                    store="Apoteket",
                    store_id=store_apotek.id,
                    is_visible=True,
                ),
                Item(
                    name="Batterier",
                    quantity=4,
                    alert_quantity=2,
                    unit="st",
                    unit_id=u.id,
                    location="Kök",
                    location_id=loc_kitchen.id,
                    store="",
                    store_id=None,
                    is_visible=True,
                ),
                Item(
                    name="Dold vara",
                    quantity=1,
                    alert_quantity=0,
                    unit="st",
                    unit_id=u.id,
                    location="Kök",
                    location_id=loc_kitchen.id,
                    store="ICA",
                    store_id=store_ica.id,
                    is_visible=False,
                ),
            ]
        )
        db.session.commit()
        return {
            "loc_kitchen_id": loc_kitchen.id,
            "loc_bathroom_id": loc_bathroom.id,
            "store_ica_id": store_ica.id,
            "store_apotek_id": store_apotek.id,
        }


def test_index_defaults_to_location_grouping_and_hides_invisible(app, client):
    ids = _seed_items(app)
    res = client.get("/")
    assert res.status_code == 200
    html = res.get_data(as_text=True)

    assert 'href="/index?group_by=location" class="group-pill active"' in html
    assert 'href="/index?group_by=store" class="group-pill "' in html
    assert f'data-storage-key="loc-{ids["loc_bathroom_id"]}"' in html
    assert f'data-storage-key="loc-{ids["loc_kitchen_id"]}"' in html
    assert "Dold vara" not in html
    assert html.index("Badrum") < html.index("Kök")


def test_index_group_by_store_orders_alphabetically_with_other_last_and_shows_location(app, client):
    ids = _seed_items(app)
    client.get("/set_language/sv")
    res = client.get("/?group_by=store")
    assert res.status_code == 200
    html = res.get_data(as_text=True)

    assert 'href="/index?group_by=store" class="group-pill active"' in html
    assert 'href="/index?group_by=location" class="group-pill "' in html
    assert f'data-storage-key="store-{ids["store_apotek_id"]}"' in html
    assert f'data-storage-key="store-{ids["store_ica_id"]}"' in html
    assert 'data-storage-key="store-other"' in html
    assert "Dold vara" not in html

    group_names = re.findall(r'<span class="location-name">([^<]+)</span>', html)
    assert group_names == ["Apoteket", "ICA", "Övrigt"]

    # Store mode shows the item's location hint in .item-alert-info
    assert "Min: 1 st · Kök" in html
    assert "Min: 1 st · Badrum" in html


def test_index_unknown_group_by_falls_back_to_location(app, client):
    ids = _seed_items(app)
    res = client.get("/?group_by=unknown")
    assert res.status_code == 200
    html = res.get_data(as_text=True)

    assert 'href="/index?group_by=location" class="group-pill active"' in html
    assert f'data-storage-key="loc-{ids["loc_kitchen_id"]}"' in html
    assert f'data-storage-key="store-{ids["store_ica_id"]}"' not in html


def test_index_grouping_toggle_translates_sv_and_en(app, client):
    _seed_items(app)

    client.get("/set_language/sv")
    sv_html = client.get("/").get_data(as_text=True)
    assert "Plats" in sv_html
    assert "Inköpsställe" in sv_html
    assert 'id="undo-toast"' not in sv_html
    assert 'class="btn-row-undo"' in sv_html
    assert 'aria-label="Ångra"' in sv_html

    client.get("/set_language/en")
    en_html = client.get("/?group_by=store").get_data(as_text=True)
    assert "Location" in en_html
    assert "Store" in en_html
    assert 'id="undo-toast"' not in en_html
    assert 'class="btn-row-undo"' in en_html
    assert 'aria-label="Undo"' in en_html
    group_names = re.findall(r'<span class="location-name">([^<]+)</span>', en_html)
    assert group_names == ["Apoteket", "ICA", "Other"]
