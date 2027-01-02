using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Primitives;
using Microsoft.Net.Http.Headers;

namespace Jellyfin.Plugin.ResolutionSelector.Services;

/// <summary>
/// Prevents Jellyfin's static file middleware from short-circuiting transformed <c>index.html</c> responses with
/// a stale <c>304 Not Modified</c> based on the untouched file on disk.
/// </summary>
/// <remarks>
/// File Transformation computes its own ETag over the transformed HTML, but does not strip <c>If-None-Match</c> or
/// <c>If-Modified-Since</c> before invoking Jellyfin's static file middleware. Any browser that cached
/// <c>index.html</c> prior to plugin installation therefore receives a stale <c>304</c> across normal reloads and
/// browser restarts until a hard refresh drops those headers. Stripping them before downstream static-file handling
/// and restoring <c>If-None-Match</c> afterward breaks that cache trap while still allowing File Transformation to
/// return <c>304</c> once the client holds the transformed ETag.
/// </remarks>
public sealed class IndexHtmlCacheMiddleware
{
    private readonly RequestDelegate _next;

    /// <summary>
    /// Initializes a new instance of the <see cref="IndexHtmlCacheMiddleware"/> class.
    /// </summary>
    /// <param name="next">The next middleware in the pipeline.</param>
    public IndexHtmlCacheMiddleware(RequestDelegate next)
    {
        _next = next;
    }

    /// <summary>
    /// Strips stale conditional request headers for transformed web <c>index.html</c> requests.
    /// </summary>
    /// <param name="context">The HTTP context.</param>
    /// <returns>A task representing the asynchronous operation.</returns>
    public async Task InvokeAsync(HttpContext context)
    {
        ArgumentNullException.ThrowIfNull(context);

        if (!RegistrationStatus.Current.TransformationRegistered || !IsWebIndexRequest(context.Request))
        {
            await _next(context).ConfigureAwait(false);
            return;
        }

        var ifNoneMatch = context.Request.Headers.IfNoneMatch;
        var hadIfNoneMatch = !StringValues.IsNullOrEmpty(ifNoneMatch);
        context.Request.Headers.Remove(HeaderNames.IfNoneMatch);
        context.Request.Headers.Remove(HeaderNames.IfModifiedSince);

        try
        {
            await _next(context).ConfigureAwait(false);
        }
        finally
        {
            if (hadIfNoneMatch)
            {
                context.Request.Headers.IfNoneMatch = ifNoneMatch;
            }
        }
    }

    /// <summary>
    /// Returns whether the request targets Jellyfin's web client <c>index.html</c>.
    /// </summary>
    /// <param name="request">The incoming HTTP request.</param>
    /// <returns><c>true</c> if the request targets <c>/web</c>, <c>/web/</c>, or <c>/web/index.html</c>.</returns>
    internal static bool IsWebIndexRequest(HttpRequest request)
    {
        if (!HttpMethods.IsGet(request.Method) && !HttpMethods.IsHead(request.Method))
        {
            return false;
        }

        var path = request.Path.Value;
        if (string.IsNullOrEmpty(path))
        {
            return false;
        }

        return path.EndsWith("/web", StringComparison.OrdinalIgnoreCase)
            || path.EndsWith("/web/", StringComparison.OrdinalIgnoreCase)
            || path.EndsWith("/web/index.html", StringComparison.OrdinalIgnoreCase);
    }
}
