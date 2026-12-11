"""Optional Cloud Run functions entrypoint; Docker deployment runs app.server."""
def what_if(request):
    from flask import Response
    from app.server import SECURITY, dispatch
    from app.identity import IdentityError, request_identity
    from app.server import encoded
    import json
    try:
        identity=request_identity(request.headers,request.remote_addr or 'public') if request.method=='POST' else 'read-only'
        status,content_type,content = dispatch(request.method,request.full_path,request.get_data(cache=False),identity)
    except IdentityError as exc:
        status,content_type,content=exc.status,'application/json',encoded({'error':str(exc),'code':'identity_unavailable'})
    headers={**SECURITY,'Cache-Control':'no-store'}
    if status==429 and isinstance(content,bytes) and (retry:=json.loads(content).get('retry_after')):
        headers['Retry-After']=str(retry)
    return Response(content,status=status,content_type=content_type,headers=headers)
