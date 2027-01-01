using System.Net.Mime;
using System.Security.Cryptography;
using System.Text.Json.Serialization;
using Jellyfin.Plugin.ResolutionSelector.Configuration;
using Jellyfin.Plugin.ResolutionSelector.Services;
using MediaBrowser.Common.Api;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Net.Http.Headers;

namespace Jellyfin.Plugin.ResolutionSelector.Controllers;

/// <summary>
/// Serves the browser client and plugin status.
/// </summary>
[ApiController]
[Route("ResolutionSelector")]
public class ResolutionSelectorController : ControllerBase
{
    private static readonly Lazy<Asset> _script = new(() => Asset.Load("resolution-selector.js", "text/javascript; charset=utf-8"));
    private static readonly Lazy<Asset> _stylesheet = new(() => Asset.Load("resolution-selector.css", "text/css; charset=utf-8"));

    /// <summary>
    /// Gets the client script. Anonymous because the login page loads it too.
    /// </summary>
    /// <returns>The script.</returns>
    [HttpGet("client.js")]
    [AllowAnonymous]
    [ProducesResponseType(StatusCodes.Status200OK)]
    public ActionResult GetClientScript() => ServeAsset(_script.Value);

    /// <summary>
    /// Gets the client stylesheet.
    /// </summary>
    /// <returns>The stylesheet.</returns>
    [HttpGet("client.css")]
    [AllowAnonymous]
    [ProducesResponseType(StatusCodes.Status200OK)]
    public ActionResult GetClientStylesheet() => ServeAsset(_stylesheet.Value);

    /// <summary>
    /// Gets the settings the client needs.
    /// </summary>
    /// <returns>The client settings.</returns>
    [HttpGet("config")]
    [AllowAnonymous]
    [Produces(MediaTypeNames.Application.Json)]
    [ProducesResponseType(StatusCodes.Status200OK)]
    public ActionResult<ClientConfigDto> GetConfig()
    {
        var config = Plugin.Instance?.Configuration ?? new PluginConfiguration();
        return new ClientConfigDto(config.Enabled, config.ShowOsdButton, config.ShowInSettingsMenu, Plugin.VersionString);
    }

    /// <summary>
    /// Gets the File Transformation registration status for the dashboard page.
    /// </summary>
    /// <returns>The status.</returns>
    [HttpGet("status")]
    [Authorize(Policy = Policies.RequiresElevation)]
    [Produces(MediaTypeNames.Application.Json)]
    [ProducesResponseType(StatusCodes.Status200OK)]
    public ActionResult<StatusDto> GetStatus()
    {
        var status = RegistrationStatus.Current;
        return new StatusDto(
            Plugin.VersionString,
            status.FileTransformationDetected,
            status.TransformationRegistered,
            status.LastError);
    }

    private FileContentResult ServeAsset(Asset asset)
    {
        // Revalidate every time; an unchanged file costs one empty 304 response.
        Response.Headers.CacheControl = "no-cache";
        return File(asset.Content, asset.ContentType, lastModified: null, asset.ETag);
    }

    /// <summary>
    /// Settings read by the browser client.
    /// </summary>
    /// <param name="Enabled">Whether the selector is enabled.</param>
    /// <param name="ShowOsdButton">Whether to show the player button.</param>
    /// <param name="ShowInSettingsMenu">Whether to extend the settings menu.</param>
    /// <param name="Version">The plugin version.</param>
    public sealed record ClientConfigDto(
        [property: JsonPropertyName("enabled")] bool Enabled,
        [property: JsonPropertyName("showOsdButton")] bool ShowOsdButton,
        [property: JsonPropertyName("showInSettingsMenu")] bool ShowInSettingsMenu,
        [property: JsonPropertyName("version")] string Version);

    /// <summary>
    /// Status shown on the dashboard page.
    /// </summary>
    /// <param name="Version">The plugin version.</param>
    /// <param name="FileTransformationDetected">Whether File Transformation is loaded.</param>
    /// <param name="TransformationRegistered">Whether our transformation is registered.</param>
    /// <param name="LastError">The last registration error.</param>
    public sealed record StatusDto(
        [property: JsonPropertyName("version")] string Version,
        [property: JsonPropertyName("fileTransformationDetected")] bool FileTransformationDetected,
        [property: JsonPropertyName("transformationRegistered")] bool TransformationRegistered,
        [property: JsonPropertyName("lastError")] string? LastError);

    private sealed record Asset(byte[] Content, string ContentType, EntityTagHeaderValue ETag)
    {
        public static Asset Load(string fileName, string contentType)
        {
            var resourceName = $"{typeof(Plugin).Namespace}.Web.{fileName}";
            using var stream = typeof(Plugin).Assembly.GetManifestResourceStream(resourceName)
                ?? throw new InvalidOperationException($"Missing embedded resource {resourceName}");
            using var buffer = new MemoryStream();
            stream.CopyTo(buffer);

            var content = buffer.ToArray();
            var hash = Convert.ToHexStringLower(SHA256.HashData(content))[..16];
            return new Asset(content, contentType, new EntityTagHeaderValue($"\"{hash}\""));
        }
    }
}
