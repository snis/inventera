# Inventera (v2.6.0)

Inventera is a modern, mobile-friendly inventory and shopping list web application built with Flask and SQLite, designed to integrate seamlessly with **Home Assistant** (as a Home Assistant Add-on via Ingress, standalone, or via direct local access) and **Home Assistant To-do lists**.

## Features

- **Inventory Check (`/`)**:
  - Switchable grouping between **Location** (room-by-room counting) and **Store** (for quickly checking off deliveries from a specific store; store view also displays each item's location).
  - Collapsible sections with per-mode collapsed state remembered in `localStorage` (`loc-*` and `store-*`), plus a **Collapse all / Expand all** toggle.
  - Large touch-friendly `+` / `−` stepper controls and manual quantity input that **auto-save immediately** via AJAX (debounced when typing), with a **per-row Undo (`↺`)** button beside the `✓` checkmark (which can still confirm unchanged stock or retry on error).
  - Configurable 3-stage row age color thresholds (green / orange / red) and stock-level warning gradients.
- **Shopping List & Home Assistant To-do Sync (`/shopping`)**:
  - Automatically lists visible items at or below their minimum threshold (`quantity <= alert_quantity`), grouped by **Store**, with copy-to-clipboard support.
  - Automatic per-item sync to **Home Assistant `todo.*` entities** (Local To-do, Google Tasks, Todoist, etc.) when saving quantities, plus a manual full sync in Settings and optional automatic removal of restocked items.
- **Manage Items (`/inventory`)**:
  - Wide responsive table with a **sticky header** on scroll.
  - **Sortable columns** by **Name**, **Location** (default), and **Store** with pagination support.
  - **Dropdowns** for **Unit**, **Location**, and **Store** backed by database IDs (`units`, `locations`, `stores` tables).
  - **Visibility toggle** (eye icon) to hide/pause discontinued or seasonal items from the Inventory check and Shopping list without deleting them.
  - In-place item editing and renaming with case-insensitive Unicode uniqueness and optimistic locking (`version`).
- **Settings (`/settings`)**:
  - Configure **Home Assistant** URL and Long-Lived Access Token (or automatic Supervisor API when running as an HA Add-on), with connection test and live `todo.*` discovery.
  - Map each **Store** (plus a fallback default) to a Home Assistant `todo.*` list, toggle automatic removal of restocked items, and trigger a full sync.
  - Configure **Inventory Age Color Thresholds** (green and orange day limits).
  - **Add, rename (updates all linked items by ID), and delete** Units, Locations, and Stores.
  - **Backup & Restore**: export and restore your inventory, dropdown options, and non-secret settings as JSON.
- **Security, Ingress & Direct Access**:
  - Home Assistant Ingress support with optional direct public access on port `5000` (inventory check page `/` only; admin pages `/inventory`, `/shopping`, and `/settings` remain restricted to Ingress in Add-on mode).
  - CSRF protection (`Flask-WTF`) and local vendored frontend assets (`app/static/vendor/` — no external CDNs).
- **i18n & Home Assistant Theme**:
  - Full **Swedish (`sv`)** and **English (`en`)** support via JSON translation files (`app/translations/sv.json` and `app/translations/en.json`), switchable in the navbar.
  - Automatic Home Assistant theme & dark mode bridge (`app/static/ha-theme.js`).

## Installation & Deployment

### Home Assistant Add-on

1. In Home Assistant, go to **Settings → Add-ons → Add-on Store**.
2. Open the top-right menu (**⋮**) → **Repositories**, add `https://github.com/snis/inventera`, and install **Inventory**.
   *(Alternatively, for a local add-on under `/addons/inventera`, place the repository files there and reload the Add-on Store.)*
3. Start the add-on. Persistent data (`/data/db.sqlite3` and `.secret_key`) is stored automatically in `/data`.

#### Updating the Add-on in Home Assistant

1. Go to **Settings → Add-ons → Add-on Store**.
2. Click the top-right menu (**⋮**) → **Check for updates** (for local add-ons under `/addons`, click **Reload** after updating the files).
3. Open **Inventory** under **Settings → Add-ons** and click **Update** (or **Rebuild** for local add-ons).

### Docker Compose (Standalone)

```yaml
services:
  inventory-app:
    build: https://github.com/snis/inventera.git#v2.6.0
    container_name: inventory-app
    ports:
      - "5000:5000"
    environment:
      - TZ=Europe/Stockholm
    volumes:
      - /path/to/inventory-db:/app/instance
    restart: unless-stopped
```

### Local Development

1. Clone the repository and sync dependencies with [uv](https://docs.astral.sh/uv/):
   ```bash
   git clone https://github.com/snis/inventera.git
   cd inventera
   uv sync
   ```
2. Run database migrations and start the development server:
   ```bash
   uv run flask --app wsgi db upgrade
   uv run run.py
   ```
3. Open `http://localhost:5000` in your browser.

#### Testing & Quality Checks

```bash
uv run pytest -v
uv run ruff check . && uv run ruff format --check .
```

Database schema creation is handled via Alembic/Flask-Migrate (`migrations/`). In Home Assistant Add-on mode (`config.yaml`), the SQLite database and persistent `.secret_key` are stored in `/data`; otherwise they are stored in `instance/`. Item names must be unique regardless of letter case, including Unicode characters. Existing database files are never replaced automatically.

## Environment Variables

| Variable | Description | Default |
|---|---|---|
| `TZ` | Container timezone | System default |
| `SECRET_KEY` | Flask session secret key | Generated once and persisted in `.secret_key` |
| `HA_URL` | Optional initial Home Assistant URL (overridden by Settings DB) | `""` |
| `HA_TOKEN` | Optional initial Home Assistant token (overridden by Settings DB) | `""` |

## Project Structure

```text
inventera/
├── app/
│   ├── __init__.py             # App factory, IngressMiddleware, i18n globals & DB setup
│   ├── config.py               # Runtime mode, data paths, secret key & UTC time helper
│   ├── extensions.py           # SQLAlchemy, Flask-Migrate & CSRFProtect instances
│   ├── controllers/
│   │   ├── main.py             # Main inventory check view (/) with location/store grouping
│   │   ├── inventory.py        # Manage items (/inventory), AJAX saves, /shopping, /sync_ha
│   │   └── settings.py         # Settings (/settings), HA test, options CRUD, backup/restore
│   ├── integrations/
│   │   └── home_assistant.py   # Home Assistant REST API client & config resolution
│   ├── models/
│   │   ├── item.py             # Item, Unit, Location, Store SQLAlchemy models
│   │   └── settings.py         # Settings key-value store
│   ├── presentation/
│   │   └── colors.py           # Stock-level & configurable age row color calculation
│   ├── services/
│   │   ├── backup.py           # JSON backup export & atomic restore
│   │   ├── inventory.py        # Grouped inventory and low-stock queries
│   │   ├── options.py          # Unit, Location & Store CRUD with item syncing
│   │   └── shopping_sync.py    # Home Assistant To-do synchronization
│   ├── static/
│   │   ├── style.css           # Responsive light/dark styling & HA theme variables
│   │   ├── ha-theme.js         # Parent HA iframe theme & dark mode bridge
│   │   └── vendor/             # Local jQuery & Font Awesome assets (no external CDNs)
│   ├── templates/
│   │   ├── includes/           # Navbar & pagination partials
│   │   ├── base.html           # Shared base layout & CSRF setup
│   │   ├── index.html          # Inventory check view (auto-save & per-row undo)
│   │   ├── inventory.html      # Manage items view
│   │   ├── shopping.html       # Shopping list view
│   │   ├── settings.html       # Admin settings view
│   │   └── error.html          # Error page
│   ├── translations/
│   │   ├── sv.json             # Swedish translations
│   │   └── en.json             # English translations
│   └── utils/
│       ├── i18n.py             # JSON translation loader & locale detection
│       └── responses.py        # AJAX/HTML response helpers
├── migrations/                 # Alembic / Flask-Migrate schema migrations
├── tests/                      # Pytest & Node.js frontend test suite
├── instance/                   # SQLite database directory (gitignored)
├── config.yaml                 # Home Assistant Add-on configuration
├── pyproject.toml              # Project metadata & dependencies (uv)
├── uv.lock                     # Locked dependency versions
├── wsgi.py                     # Production Gunicorn WSGI entrypoint
├── run.py                      # Local development entrypoint
└── Dockerfile
```
