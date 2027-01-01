using MediaBrowser.Model.Plugins;

namespace Jellyfin.Plugin.ResolutionSelector.Configuration;

/// <summary>
/// Server-wide plugin settings. The chosen resolution and bitrate are stored per browser, not here.
/// </summary>
public class PluginConfiguration : BasePluginConfiguration
{
    /// <summary>
    /// Gets or sets a value indicating whether the selector is injected into the web client.
    /// </summary>
    public bool Enabled { get; set; } = true;

    /// <summary>
    /// Gets or sets a value indicating whether the quick button is shown in the video player controls.
    /// </summary>
    public bool ShowOsdButton { get; set; } = true;

    /// <summary>
    /// Gets or sets a value indicating whether a Resolution entry is added to the player's settings menu.
    /// </summary>
    public bool ShowInSettingsMenu { get; set; } = true;
}
