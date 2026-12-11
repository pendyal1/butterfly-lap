"""Partition quotas by a verified IAP user instead of the Cloud Run proxy IP.

Unsigned email/forwarded headers are never used as identity. Outside the protected
deployment, the direct peer address remains the local-development fallback.
"""
import hashlib
import json
import os
import threading
import time
from urllib.request import urlopen

KEY_URL = 'https://www.gstatic.com/iap/verify/public_key'
_lock = threading.Lock()
_keys = None
_keys_until = 0


class IdentityError(Exception):
    def __init__(self, message, status=401):
        super().__init__(message)
        self.status=status


def expected_audience():
    configured=os.environ.get('WHAT_IF_IAP_AUDIENCE')
    if configured:return configured
    if os.environ.get('K_SERVICE')=='what-if' and os.environ.get('GOOGLE_CLOUD_PROJECT')=='ieor-4570-f26-ap4839':
        return '/projects/1027747864849/locations/us-east1/services/what-if'
    return None


def public_keys():
    global _keys, _keys_until
    with _lock:
        if _keys is not None and time.monotonic() < _keys_until:return _keys
        try:
            with urlopen(KEY_URL,timeout=5) as response:
                keys=json.load(response)
            if not isinstance(keys,dict) or not keys:raise ValueError('Empty key set')
        except Exception as exc:
            raise IdentityError('Couldn’t verify your sign-in right now. Please try again.',503) from exc
        _keys=keys
        # Refresh regularly; never use expired keys when a refresh fails.
        _keys_until=time.monotonic()+300
        return keys


def verify_assertion(assertion, audience):
    from google.auth import jwt
    header=jwt.decode_header(assertion)
    if header.get('alg')!='ES256':raise ValueError('Invalid IAP algorithm')
    claims=jwt.decode(assertion,certs=public_keys(),audience=audience,clock_skew_in_seconds=30)
    if claims.get('iss')!='https://cloud.google.com/iap' or not claims.get('sub'):
        raise ValueError('Invalid IAP issuer or subject')
    if claims['exp']-claims['iat']>660:raise ValueError('Invalid IAP lifetime')
    return claims


def request_identity(headers, peer):
    audience=expected_audience()
    if not audience:return 'peer:'+str(peer)
    assertion=headers.get('X-Goog-IAP-JWT-Assertion')
    if not isinstance(assertion,str) or not assertion or len(assertion)>16384:
        raise IdentityError('Your sign-in could not be verified. Refresh the page and sign in again.')
    try:claims=verify_assertion(assertion,audience)
    except IdentityError:raise
    except Exception as exc:
        raise IdentityError('Your sign-in could not be verified. Refresh the page and sign in again.') from exc
    return 'iap:'+hashlib.sha256(claims['sub'].encode()).hexdigest()
