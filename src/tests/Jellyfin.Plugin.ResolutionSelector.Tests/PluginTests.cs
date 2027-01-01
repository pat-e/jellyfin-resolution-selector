using System.Text.RegularExpressions;
using Xunit;

namespace Jellyfin.Plugin.ResolutionSelector.Tests;

public sealed class PluginTests : IDisposable
{
    private readonly PluginFixture _fixture = new();

    public void Dispose() => _fixture.Dispose();

    [Fact]
    public void ConfigPageIsEmbeddedAndUsesThePluginId()
    {
        var page = Assert.Single(_fixture.Plugin.GetPages());

        using var stream = typeof(Plugin).Assembly.GetManifestResourceStream(page.EmbeddedResourcePath);
        Assert.NotNull(stream);
        using var reader = new StreamReader(stream);
        Assert.Contains($"'{Plugin.PluginGuid}'", reader.ReadToEnd(), StringComparison.Ordinal);
        Assert.Equal(Guid.Parse(Plugin.PluginGuid), _fixture.Plugin.Id);
    }

    [Theory]
    [InlineData("manifest.json")]
    [InlineData("build.yaml")]
    public void PackagingFilesUseThePluginId(string fileName)
    {
        var directory = new DirectoryInfo(AppContext.BaseDirectory);
        while (directory is not null && !File.Exists(Path.Combine(directory.FullName, fileName)))
        {
            directory = directory.Parent;
        }

        Assert.NotNull(directory);
        var guid = Regex.Match(File.ReadAllText(Path.Combine(directory.FullName, fileName)), "guid\"?: \"([^\"]+)\"");
        Assert.Equal(Plugin.PluginGuid, guid.Groups[1].Value);
    }
}
