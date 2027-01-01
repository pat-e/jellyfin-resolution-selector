using Jellyfin.Plugin.ResolutionSelector.Configuration;
using MediaBrowser.Common.Net;
using MediaBrowser.Controller;
using MediaBrowser.Controller.Configuration;
using MediaBrowser.Model.Serialization;
using Moq;
using Xunit;

// Plugin.Instance is static, so tests that use it must not run in parallel.
[assembly: CollectionBehavior(DisableTestParallelization = true)]

namespace Jellyfin.Plugin.ResolutionSelector.Tests;

/// <summary>Creates a real plugin instance backed by a temporary directory.</summary>
public sealed class PluginFixture : IDisposable
{
    private readonly string _directory = Directory.CreateTempSubdirectory("resolution-selector-").FullName;

    public PluginFixture()
    {
        var paths = new Mock<IServerApplicationPaths>();
        paths.Setup(p => p.PluginsPath).Returns(_directory);
        paths.Setup(p => p.PluginConfigurationsPath).Returns(_directory);

        var serializer = new Mock<IXmlSerializer>();
        serializer.Setup(s => s.DeserializeFromFile(typeof(PluginConfiguration), It.IsAny<string>()))
            .Returns(() => new PluginConfiguration());

        var configurationManager = new Mock<IServerConfigurationManager>();
        configurationManager.Setup(c => c.GetConfiguration(NetworkConfigurationStore.StoreKey)).Returns(Network);

        Plugin = new Plugin(paths.Object, serializer.Object, configurationManager.Object);
    }

    public Plugin Plugin { get; }

    public NetworkConfiguration Network { get; } = new();

    public void Dispose() => Directory.Delete(_directory, true);
}
