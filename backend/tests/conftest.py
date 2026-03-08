import os
import requests
import pytest
from dotenv import load_dotenv

# Shared API client and base URL fixture for Smart Study Companion backend tests
load_dotenv('/app/frontend/.env')


def _get_base_url() -> str:
    base = os.environ.get('EXPO_PUBLIC_BACKEND_URL') or os.environ.get('EXPO_BACKEND_URL')
    if not base:
        pytest.skip('EXPO_PUBLIC_BACKEND_URL/EXPO_BACKEND_URL is missing for API tests', allow_module_level=True)
    return base.rstrip('/')


@pytest.fixture(scope='session')
def base_url() -> str:
    return _get_base_url()


@pytest.fixture(scope='session')
def api_client() -> requests.Session:
    session = requests.Session()
    session.headers.update({'Content-Type': 'application/json'})
    return session
