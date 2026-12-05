"""Optional Cloud Run functions entrypoint; Docker deployment runs app.server."""
def butterfly_lap(request):
    from flask import Response
    from app.server import SECURITY, dispatch
    status,content_type,content = dispatch(request.method,request.full_path,request.get_data(cache=False),request.remote_addr or 'public')
    return Response(content,status=status,content_type=content_type,headers={**SECURITY,'Cache-Control':'no-store'})
