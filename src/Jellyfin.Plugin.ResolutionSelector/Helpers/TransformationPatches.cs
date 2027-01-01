using System.Net;
using System.Text.Json.Serialization;
using MediaBrowser.Common.Net;

namespace Jellyfin.Plugin.ResolutionSelector.Helpers;

/// <summary>
/// The object File Transformation hands to a callback.
/// </summary>
public class PatchRequestPayload
{
    /// <summary>
    /// Gets or sets the current file contents.
    /// </summary>
    [JsonPropertyName("contents")]
    public string? Contents { get; set; }
}

/// <summary>
/// Callbacks invoked by the File Transformation plugin.
/// </summary>
public static class TransformationPatches
{
    private const string InjectionMarker = "plugin=\"ResolutionSelector\"";

    /// <summary>
    /// Adds the client script and stylesheet to the web client's <c>index.html</c>.
    /// Called by File Transformation through reflection for every request, so settings apply without a restart.
    /// </summary>
    /// <param name="payload">The file contents.</param>
    /// <returns>The patched file contents.</returns>
    public static string TransformIndexHtml(PatchRequestPayload payload)
    {
        ArgumentNullException.ThrowIfNull(payload);

        var html = payload.Contents ?? string.Empty;
        var plugin = Plugin.Instance;
        if (!(plugin?.Configuration?.Enabled ?? true))
        {
            return html;
        }

        var baseUrl = plugin?.ServerConfigurationManager.GetNetworkConfiguration().BaseUrl;
        return InjectClient(html, baseUrl, Plugin.VersionString);
    }

    /// <summary>
    /// Inserts the client tags before <c>&lt;/head&gt;</c>.
    /// </summary>
    /// <param name="html">The page.</param>
    /// <param name="baseUrl">The configured Jellyfin base URL.</param>
    /// <param name="version">The plugin version, used for cache busting.</param>
    /// <returns>The patched page, or the input if it was already patched or has no head.</returns>
    internal static string InjectClient(string html, string? baseUrl, string version)
    {
        if (html.Contains(InjectionMarker, StringComparison.Ordinal))
        {
            return html;
        }

        var headEnd = html.IndexOf("</head>", StringComparison.OrdinalIgnoreCase);
        if (headEnd < 0)
        {
            return html;
        }

        var rootPath = WebUtility.HtmlEncode(NormalizeBaseUrl(baseUrl));
        var encodedVersion = WebUtility.HtmlEncode(version);

        // No defer: the script has to hook window.Events before Jellyfin's deferred bundles assign it.
        var tags =
            $"<link rel=\"stylesheet\" href=\"{rootPath}/ResolutionSelector/client.css?v={encodedVersion}\">"
            + $"<script {InjectionMarker} version=\"{encodedVersion}\" src=\"{rootPath}/ResolutionSelector/client.js?v={encodedVersion}\"></script>";

        return html.Insert(headEnd, tags);
    }

    /// <summary>
    /// Normalizes a base URL to either an empty string or <c>/path</c> without a trailing slash.
    /// </summary>
    /// <param name="baseUrl">The configured base URL.</param>
    /// <returns>The normalized base URL.</returns>
    internal static string NormalizeBaseUrl(string? baseUrl)
    {
        var trimmed = baseUrl?.Trim().Trim('/');
        return string.IsNullOrEmpty(trimmed) ? string.Empty : "/" + trimmed;
    }
}
