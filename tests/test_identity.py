import os
import unittest
from unittest.mock import patch

from app.identity import IdentityError, request_identity


class IdentityTests(unittest.TestCase):
    def test_direct_local_requests_ignore_unsigned_proxy_headers(self):
        with patch.dict(os.environ,{},clear=True):
            self.assertEqual(request_identity({'X-Forwarded-For':'spoof','X-Goog-Authenticated-User-Id':'spoof'},'127.0.0.1'),'peer:127.0.0.1')

    def test_verified_users_behind_same_proxy_get_separate_buckets(self):
        with patch.dict(os.environ,{'WHAT_IF_IAP_AUDIENCE':'test-audience'}),patch('app.identity.verify_assertion') as verify:
            verify.side_effect=[{'sub':'user-one'},{'sub':'user-two'},{'sub':'user-one'}]
            a=request_identity({'X-Goog-IAP-JWT-Assertion':'valid-one'},'proxy')
            b=request_identity({'X-Goog-IAP-JWT-Assertion':'valid-two'},'proxy')
            again=request_identity({'X-Goog-IAP-JWT-Assertion':'refreshed-one'},'another-proxy')
        self.assertNotEqual(a,b)
        self.assertEqual(a,again)
        self.assertNotIn('user-one',a)
        self.assertEqual(verify.call_args.args,('refreshed-one','test-audience'))

    def test_protected_deployment_never_falls_back_to_proxy_or_unsigned_email(self):
        with patch.dict(os.environ,{'K_SERVICE':'what-if','GOOGLE_CLOUD_PROJECT':'ieor-4570-f26-ap4839'},clear=True):
            with self.assertRaises(IdentityError):request_identity({'X-Goog-Authenticated-User-Email':'spoof@columbia.edu'},'proxy')
            with patch('app.identity.verify_assertion',side_effect=ValueError('bad signature')):
                with self.assertRaises(IdentityError):request_identity({'X-Goog-IAP-JWT-Assertion':'forged'},'proxy')

    def test_key_service_outage_is_retryable_not_anonymous_fallback(self):
        with patch.dict(os.environ,{'WHAT_IF_IAP_AUDIENCE':'test-audience'}),patch('app.identity.verify_assertion',side_effect=IdentityError('Key service unavailable',503)):
            with self.assertRaises(IdentityError) as caught:request_identity({'X-Goog-IAP-JWT-Assertion':'token'},'proxy')
        self.assertEqual(caught.exception.status,503)

    def test_real_signature_audience_expiry_and_issuer(self):
        try:
            from google.auth import jwt
            from google.auth.crypt import es256
            from cryptography.hazmat.primitives.asymmetric import ec
            from cryptography.hazmat.primitives import serialization
        except ImportError:self.skipTest('Google auth and cryptography are installed by production requirements')
        import time
        from app.identity import verify_assertion
        private=ec.generate_private_key(ec.SECP256R1())
        pem=private.private_bytes(serialization.Encoding.PEM,serialization.PrivateFormat.PKCS8,serialization.NoEncryption())
        public=private.public_key().public_bytes(serialization.Encoding.PEM,serialization.PublicFormat.SubjectPublicKeyInfo).decode()
        signer=es256.ES256Signer.from_string(pem,key_id='test-key')
        now=int(time.time())
        claims={'iss':'https://cloud.google.com/iap','aud':'audience','sub':'user','iat':now-10,'exp':now+590}
        def token(values):return jwt.encode(signer,values,header={'alg':'ES256'}).decode()
        with patch('app.identity.public_keys',return_value={'test-key':public}):
            self.assertEqual(verify_assertion(token(claims),'audience')['sub'],'user')
            for changes in [{'aud':'other'},{'iss':'attacker'},{'exp':now-60},{'sub':''},{'exp':now+1200}]:
                with self.assertRaises(ValueError):verify_assertion(token({**claims,**changes}),'audience')
            forged=token(claims)
            with self.assertRaises(ValueError):verify_assertion(forged[:-10]+'aaaaaaaaaa','audience')
