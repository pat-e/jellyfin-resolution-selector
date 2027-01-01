using System.Globalization;
using Jellyfin.Plugin.ResolutionSelector.Configuration;
using MediaBrowser.Common.Configuration;
using MediaBrowser.Common.Plugins;
using MediaBrowser.Controller.Configuration;
using MediaBrowser.Model.Plugins;
using MediaBrowser.Model.Serialization;

namespace Jellyfin.Plugin.ResolutionSelector;

/// <summary>
/// Plugin entry point.
/// </summary>
public class Plugin : BasePlugin<PluginConfiguration>, IHasWebPages
{
    /// <summary>
    /// The plugin id. Must match <c>build.yaml</c>, <c>manifest.json</c> and <c>configPage.html</c>.
    /// </summary>
    public const string PluginGuid = "6b9229d9-2ae7-4480-9f2e-fe431c35f7ba";

    /// <summary>
    /// Initializes a new instance of the <see cref="Plugin"/> class.
    /// </summary>
    /// <param name="applicationPaths">The application paths.</param>
    /// <param name="xmlSerializer">The XML serializer.</param>
    /// <param name="serverConfigurationManager">The server configuration manager.</param>
    public Plugin(
        IApplicationPaths applicationPaths,
        IXmlSerializer xmlSerializer,
        IServerConfigurationManager serverConfigurationManager)
        : base(applicationPaths, xmlSerializer)
    {
        ServerConfigurationManager = serverConfigurationManager;
        Instance = this;
    }

    /// <summary>
    /// Gets the running plugin instance.
    /// </summary>
    public static Plugin? Instance { get; private set; }

    /// <summary>
    /// Gets the plugin version as shown to clients.
    /// </summary>
    public static string VersionString { get; } = typeof(Plugin).Assembly.GetName().Version?.ToString() ?? "0.0.0.0";

    /// <inheritdoc />
    public override string Name => "Resolution Selector";

    /// <inheritdoc />
    public override Guid Id { get; } = Guid.Parse(PluginGuid);

    /// <inheritdoc />
    public override string Description => "Adds a combined resolution and bitrate selector to the web video player.";

    /// <summary>
    /// Gets the server configuration manager.
    /// </summary>
    public IServerConfigurationManager ServerConfigurationManager { get; }

    /// <inheritdoc />
    public IEnumerable<PluginPageInfo> GetPages()
    {
        yield return new PluginPageInfo
        {
            Name = Name,
            EmbeddedResourcePath = string.Format(CultureInfo.InvariantCulture, "{0}.Configuration.configPage.html", GetType().Namespace)
        };
    }
}
