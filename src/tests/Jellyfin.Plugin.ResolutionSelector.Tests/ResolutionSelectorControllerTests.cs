using System.Reflection;
using System.Text;
using System.Text.Json;
using Jellyfin.Plugin.ResolutionSelector.Controllers;
using Jellyfin.Plugin.ResolutionSelector.Services;
using MediaBrowser.Common.Api;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Xunit;

namespace Jellyfin.Plugin.ResolutionSelector.Tests;

public sealed class ResolutionSelectorControllerTests : IDisposable
{
    private readonly PluginFixture _fixture = new();

    private readonly ResolutionSelectorController _controller = new()
    {
        ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() }
    };

    public void Dispose() => _fixture.Dispose();

    [Fact]
    public void ServesScript()
    {
        var file = Assert.IsType<FileContentResult>(_controller.GetClientScript());

        Assert.StartsWith("text/javascript", file.ContentType, StringComparison.Ordinal);
        Assert.Contains("captureFromEvents", Encoding.UTF8.GetString(file.FileContents), StringComparison.Ordinal);
        Assert.NotNull(file.EntityTag);
        Assert.Equal("no-cache", _controller.Response.Headers.CacheControl);
    }

    [Fact]
    public void ServesStylesheet()
    {
        var file = Assert.IsType<FileContentResult>(_controller.GetClientStylesheet());

        Assert.StartsWith("text/css", file.ContentType, StringComparison.Ordinal);
        Assert.Contains(".rsDialog", Encoding.UTF8.GetString(file.FileContents), StringComparison.Ordinal);
    }

    [Fact]
    public void ConfigDefaultsToEverythingOn()
    {
        var json = JsonSerializer.Serialize(_controller.GetConfig().Value);

        Assert.Equal(
            $"{{\"enabled\":true,\"showOsdButton\":true,\"showInSettingsMenu\":true,\"version\":\"{Plugin.VersionString}\"}}",
            json);
    }

    [Fact]
    public void ConfigReflectsSavedSettings()
    {
        _fixture.Plugin.Configuration.ShowOsdButton = false;

        var config = _controller.GetConfig().Value!;

        Assert.True(config.Enabled);
        Assert.False(config.ShowOsdButton);
        Assert.True(config.ShowInSettingsMenu);
    }

    [Fact]
    public void StatusReportsRegistration()
    {
        RegistrationStatus.Current = new RegistrationStatus(true, false, "reason");

        var status = _controller.GetStatus().Value!;

        Assert.True(status.FileTransformationDetected);
        Assert.False(status.TransformationRegistered);
        Assert.Equal("reason", status.LastError);
        Assert.Equal(Plugin.VersionString, status.Version);
    }

    [Theory]
    [InlineData(nameof(ResolutionSelectorController.GetClientScript))]
    [InlineData(nameof(ResolutionSelectorController.GetClientStylesheet))]
    [InlineData(nameof(ResolutionSelectorController.GetConfig))]
    public void ClientEndpointsAreAnonymous(string method)
    {
        Assert.NotNull(typeof(ResolutionSelectorController).GetMethod(method)!.GetCustomAttribute<AllowAnonymousAttribute>());
    }

    [Fact]
    public void StatusRequiresAdministrator()
    {
        var method = typeof(ResolutionSelectorController).GetMethod(nameof(ResolutionSelectorController.GetStatus))!;

        Assert.Equal(Policies.RequiresElevation, method.GetCustomAttribute<AuthorizeAttribute>()?.Policy);
        Assert.Null(method.GetCustomAttribute<AllowAnonymousAttribute>());
    }
}
