using Jellyfin.Plugin.ResolutionSelector.Helpers;
using Newtonsoft.Json.Linq;
using Xunit;

namespace Jellyfin.Plugin.ResolutionSelector.Tests;

public sealed class TransformationPatchesTests : IDisposable
{
    private const string Page = "<html><head><script defer=\"defer\" src=\"main.jellyfin.bundle.js\"></script></head><body></body></html>";

    private readonly PluginFixture _fixture = new();

    public void Dispose() => _fixture.Dispose();

    private static string Transform(string? contents) =>
        TransformationPatches.TransformIndexHtml(new PatchRequestPayload { Contents = contents });

    [Fact]
    public void InjectsBothTagsRightBeforeHeadEnd()
    {
        var version = Plugin.VersionString;
        var tags = $"<link rel=\"stylesheet\" href=\"/ResolutionSelector/client.css?v={version}\">"
            + $"<script plugin=\"ResolutionSelector\" version=\"{version}\" src=\"/ResolutionSelector/client.js?v={version}\"></script>";

        Assert.Equal(Page.Replace("</head>", tags + "</head>", StringComparison.Ordinal), Transform(Page));
    }

    [Theory]
    [InlineData("", "")]
    [InlineData("/", "")]
    [InlineData("jellyfin", "/jellyfin")]
    [InlineData("/jellyfin/", "/jellyfin")]
    [InlineData("/media/jellyfin", "/media/jellyfin")]
    public void UsesConfiguredBaseUrl(string baseUrl, string expected)
    {
        _fixture.Network.BaseUrl = baseUrl;

        var result = Transform(Page);

        Assert.Contains($"src=\"{expected}/ResolutionSelector/client.js?v=", result, StringComparison.Ordinal);
        Assert.Contains($"href=\"{expected}/ResolutionSelector/client.css?v=", result, StringComparison.Ordinal);
    }

    [Fact]
    public void EncodesBaseUrl()
    {
        var result = TransformationPatches.InjectClient(Page, "/a\"><script>", "1.0.0.0");

        Assert.DoesNotContain("\"><script>/", result, StringComparison.Ordinal);
        Assert.Contains("/a&quot;&gt;&lt;script&gt;/ResolutionSelector/client.js", result, StringComparison.Ordinal);
    }

    [Fact]
    public void DoesNotInjectTwice()
    {
        var once = Transform(Page);

        Assert.Equal(once, Transform(once));
    }

    [Fact]
    public void DisabledPluginLeavesPageAlone()
    {
        _fixture.Plugin.Configuration.Enabled = false;

        Assert.Equal(Page, Transform(Page));
    }

    [Theory]
    [InlineData(null, "")]
    [InlineData("", "")]
    [InlineData("<p>no head</p>", "<p>no head</p>")]
    public void ToleratesUnexpectedContent(string? contents, string expected)
    {
        Assert.Equal(expected, Transform(contents));
    }

    [Fact]
    public void FindsHeadRegardlessOfCase()
    {
        Assert.Contains("client.js", Transform("<HEAD></HEAD>"), StringComparison.Ordinal);
    }

    [Fact]
    public void PayloadDeserializesTheWayFileTransformationDoesIt()
    {
        var payload = (PatchRequestPayload?)new JObject { { "contents", Page } }.ToObject(typeof(PatchRequestPayload));

        Assert.Equal(Page, payload?.Contents);
    }

    [Fact]
    public void PayloadDeserializesWithSystemTextJson()
    {
        var payload = System.Text.Json.JsonSerializer.Deserialize<PatchRequestPayload>("{\"contents\":\"x\"}");

        Assert.Equal("x", payload?.Contents);
    }
}
