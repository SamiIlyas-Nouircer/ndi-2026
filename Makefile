.PHONY: lock setup dev api web build test cover lint fmt docker size run clean

# Windows: run the recipes with Git for Windows' sh so they work as on Linux/macOS.
# GIT_USR is a short (8.3) path because make cannot handle spaces in SHELL;
# override it if Git is installed elsewhere: make GIT_USR=D:/Git/usr/bin setup
ifeq ($(OS),Windows_NT)
  GIT_USR ?= C:/PROGRA~1/Git/usr/bin
  SHELL := $(GIT_USR)/sh.exe
  export PATH := $(subst /,\,$(GIT_USR));$(PATH)
  BIN := .venv/Scripts
  PYTHON ?= python
else
  BIN := .venv/bin
  PYTHON ?= python3
endif

PY := backend/$(BIN)/python

# One-time: commit hook (REGLES_EQUIPE.md), Python venv with dev tools, front dependencies
setup:
	git config core.hooksPath .githooks
	$(PYTHON) -m venv backend/.venv
	$(PY) -m pip install -q --require-hashes -r backend/requirements-dev.txt
	cd frontend && npm ci --ignore-scripts

# Regenerate the hashed lock files after editing backend/requirements*.in
lock:
	$(PY) -m pip install -q uv
	cd backend && for f in requirements requirements-dev; do $(BIN)/uv pip compile -q --universal --python-version 3.12 \
	  --generate-hashes --no-header --custom-compile-command "make lock" $$f.in -o $$f.txt; done

# API (:8080, auto-reload) + Vite dev server (:5173, proxies /api and /mcp) together
dev:
	@$(MAKE) -j2 api web

api:
	cd backend && $(BIN)/uvicorn app.main:create_app --factory --reload --port 8080

web:
	cd frontend && npm run dev

# Production build: front built into backend/web/dist, served by FastAPI
build:
	cd frontend && npm ci --ignore-scripts && npm run build

run: build
	cd backend && $(BIN)/python -m app

# Same commands as CI and the Toyota pipeline (pytest-cov -> Cobertura, Vitest -> LCOV)
test:
	cd backend && $(BIN)/pytest --cov --cov-report=term --cov-report=xml:coverage.xml
	cd frontend && npm run coverage

cover:
	cd backend && $(BIN)/pytest --cov --cov-report=html && echo "open backend/htmlcov/index.html"

lint:
	cd backend && $(BIN)/ruff check . && $(BIN)/ruff format --check .
	cd frontend && npm run lint

fmt:
	cd backend && $(BIN)/ruff format . && $(BIN)/ruff check --fix .

docker:
	docker build -t ndi-2026 .

size: docker
	@docker image inspect ndi-2026 --format 'Image size: {{.Size}} bytes'

clean:
	rm -rf backend/.venv backend/htmlcov backend/.coverage backend/coverage.xml backend/web/dist frontend/node_modules frontend/coverage
