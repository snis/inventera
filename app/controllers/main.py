"""
Main blueprint for the inventory application.
Contains routes for the main index page.
"""

from flask import Blueprint, current_app, render_template, request

from app.config import utc_now
from app.extensions import db
from app.models.item import Item
from app.presentation.colors import get_row_color, get_warning_color
from app.services.inventory import get_items_by_location, get_items_by_store

# Create blueprint
main_bp = Blueprint("main", __name__)


@main_bp.route("/")
@main_bp.route("/index")
@main_bp.route("/index/<int:page>")
def index(page: int = 1):
    """
    Render the main index page showing inventory items grouped by location or store
    with collapsible sections.
    """
    try:
        group_by = request.args.get("group_by", "location")
        if group_by not in ("location", "store"):
            group_by = "location"

        grouped_items = get_items_by_store() if group_by == "store" else get_items_by_location()
        total_items = db.session.query(Item).count()

        return render_template(
            "index.html",
            grouped_items=grouped_items,
            group_by=group_by,
            get_row_color=get_row_color,
            get_warning_color=get_warning_color,
            now=utc_now(),
            total_items=total_items,
        )
    except Exception:
        current_app.logger.exception("Error rendering index")
        return render_template("error.html", message="Ett fel uppstod vid hämtning av data."), 500
