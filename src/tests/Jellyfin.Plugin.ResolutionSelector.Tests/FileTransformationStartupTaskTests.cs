using System.Reflection;
using Jellyfin.Plugin.FileTransformation;
using Jellyfin.Plugin.ResolutionSelector.Helpers;
using Jellyfin.Plugin.ResolutionSelector.Services;
using MediaBrowser.Model.Tasks;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace Jellyfin.Plugin.ResolutionSelector.Tests;

public sealed class FileTransformationStartupTaskTests : IDisposable
{
    public FileTransformationStartupTaskTests() => Reset();

    public void Dispose() => Reset();

    private static void Reset()
    {
        PluginInterface.Registered.Clear();
        PluginInterface.Failure = null;
    }

    [Fact]
    public void RegistersPayloadThatResolvesToOurCallback()
    {
        var status = FileTransformationStartupTask.Register(typeof(PluginInterface).Assembly);

        Assert.Equal(new RegistrationStatus(true, true, null), status);
        var payload = Assert.Single(PluginInterface.Registered);
        Assert.True(Guid.TryParse((string?)payload["id"], out _));
        Assert.Equal("index.html", (string?)payload["fileNamePattern"]);

        // Resolve the callback the way File Transformation does.
        var assembly = Assembly.Load((string)payload["callbackAssembly"]!);
        var method = assembly.GetType((string)payload["callbackClass"]!)?.GetMethod((string)payload["callbackMethod"]!);
        Assert.NotNull(method);
        Assert.Equal(typeof(string), method.ReturnType);
        Assert.Equal(typeof(PatchRequestPayload), Assert.Single(method.GetParameters()).ParameterType);
    }

    [Fact]
    public void ReportsMissingPlugin()
    {
        var status = FileTransformationStartupTask.Register(null);

        Assert.False(status.FileTransformationDetected);
        Assert.False(status.TransformationRegistered);
        Assert.NotNull(status.LastError);
    }

    [Fact]
    public void ReportsIncompatiblePlugin()
    {
        var status = FileTransformationStartupTask.Register(typeof(object).Assembly);

        Assert.True(status.FileTransformationDetected);
        Assert.False(status.TransformationRegistered);
        Assert.Contains("RegisterTransformation", status.LastError, StringComparison.Ordinal);
    }

    [Fact]
    public void ReportsTheActualCauseWhenRegistrationThrows()
    {
        PluginInterface.Failure = new InvalidOperationException("boom");

        var status = FileTransformationStartupTask.Register(typeof(PluginInterface).Assembly);

        Assert.Equal(new RegistrationStatus(true, false, "InvalidOperationException: boom"), status);
    }

    [Fact]
    public async Task ExecutingWithoutFileTransformationUpdatesStatusAndDoesNotThrow()
    {
        var task = new FileTransformationStartupTask(NullLogger<FileTransformationStartupTask>.Instance);

        await task.ExecuteAsync(new Progress<double>(), CancellationToken.None);

        Assert.False(RegistrationStatus.Current.FileTransformationDetected);
        Assert.Contains("not installed", RegistrationStatus.Current.LastError, StringComparison.Ordinal);
    }

    [Fact]
    public void RunsAtStartup()
    {
        var task = new FileTransformationStartupTask(NullLogger<FileTransformationStartupTask>.Instance);

        Assert.Equal(TaskTriggerInfoType.StartupTrigger, Assert.Single(task.GetDefaultTriggers()).Type);
    }

}
