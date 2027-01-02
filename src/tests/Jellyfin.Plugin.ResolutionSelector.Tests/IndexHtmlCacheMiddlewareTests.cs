using Jellyfin.Plugin.ResolutionSelector.Services;
using Microsoft.AspNetCore.Http;
using Microsoft.Net.Http.Headers;
using Xunit;

namespace Jellyfin.Plugin.ResolutionSelector.Tests;

public sealed class IndexHtmlCacheMiddlewareTests : IDisposable
{
    private readonly RegistrationStatus _originalStatus = RegistrationStatus.Current;

    public void Dispose() => RegistrationStatus.Current = _originalStatus;

    [Theory]
    [InlineData("GET", "/web", true)]
    [InlineData("GET", "/web/", true)]
    [InlineData("GET", "/web/index.html", true)]
    [InlineData("HEAD", "/web/index.html", true)]
    [InlineData("GET", "/jellyfin/web/index.html", true)]
    [InlineData("GET", "/jellyfin/WEB/INDEX.HTML", true)]
    [InlineData("POST", "/web/index.html", false)]
    [InlineData("GET", "/web/main.jellyfin.bundle.js", false)]
    [InlineData("GET", "/Items/123/PlaybackInfo", false)]
    [InlineData("GET", "/", false)]
    public void IdentifiesWebIndexRequests(string method, string path, bool expected)
    {
        var context = new DefaultHttpContext();
        context.Request.Method = method;
        context.Request.Path = path;

        Assert.Equal(expected, IndexHtmlCacheMiddleware.IsWebIndexRequest(context.Request));
    }

    [Fact]
    public async Task StripsStaleConditionalHeadersAndRestoresIfNoneMatchWhenRegistered()
    {
        RegistrationStatus.Current = new RegistrationStatus(true, true, null);
        var context = new DefaultHttpContext();
        context.Request.Method = HttpMethods.Get;
        context.Request.Path = "/web/index.html";
        context.Request.Headers.IfNoneMatch = "\"1dd658fb311d8c1\"";
        context.Request.Headers.IfModifiedSince = "Mon, 26 Oct 2026 21:19:35 GMT";

        string? seenIfNoneMatch = "untouched";
        string? seenIfModifiedSince = "untouched";
        var middleware = new IndexHtmlCacheMiddleware(ctx =>
        {
            seenIfNoneMatch = ctx.Request.Headers.IfNoneMatch.ToString();
            seenIfModifiedSince = ctx.Request.Headers.IfModifiedSince.ToString();
            return Task.CompletedTask;
        });

        await middleware.InvokeAsync(context);

        Assert.Equal(string.Empty, seenIfNoneMatch);
        Assert.Equal(string.Empty, seenIfModifiedSince);
        Assert.Equal("\"1dd658fb311d8c1\"", context.Request.Headers.IfNoneMatch.ToString());
        Assert.Equal(string.Empty, context.Request.Headers.IfModifiedSince.ToString());
    }

    [Fact]
    public async Task LeavesHeadersAloneWhenNotRegistered()
    {
        RegistrationStatus.Current = new RegistrationStatus(false, false, null);
        var context = new DefaultHttpContext();
        context.Request.Method = HttpMethods.Get;
        context.Request.Path = "/web/index.html";
        context.Request.Headers.IfNoneMatch = "\"1dd658fb311d8c1\"";
        context.Request.Headers.IfModifiedSince = "Mon, 26 Oct 2026 21:19:35 GMT";

        string? seenIfNoneMatch = null;
        string? seenIfModifiedSince = null;
        var middleware = new IndexHtmlCacheMiddleware(ctx =>
        {
            seenIfNoneMatch = ctx.Request.Headers.IfNoneMatch.ToString();
            seenIfModifiedSince = ctx.Request.Headers.IfModifiedSince.ToString();
            return Task.CompletedTask;
        });

        await middleware.InvokeAsync(context);

        Assert.Equal("\"1dd658fb311d8c1\"", seenIfNoneMatch);
        Assert.Equal("Mon, 26 Oct 2026 21:19:35 GMT", seenIfModifiedSince);
    }

    [Fact]
    public async Task LeavesNonIndexRequestsAlone()
    {
        RegistrationStatus.Current = new RegistrationStatus(true, true, null);
        var context = new DefaultHttpContext();
        context.Request.Method = HttpMethods.Get;
        context.Request.Path = "/web/main.jellyfin.bundle.js";
        context.Request.Headers.IfNoneMatch = "\"abc\"";

        string? seenIfNoneMatch = null;
        var middleware = new IndexHtmlCacheMiddleware(ctx =>
        {
            seenIfNoneMatch = ctx.Request.Headers.IfNoneMatch.ToString();
            return Task.CompletedTask;
        });

        await middleware.InvokeAsync(context);

        Assert.Equal("\"abc\"", seenIfNoneMatch);
    }
}
