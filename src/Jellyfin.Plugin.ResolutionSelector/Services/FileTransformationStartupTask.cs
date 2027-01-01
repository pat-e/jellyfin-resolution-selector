using System.Reflection;
using System.Runtime.Loader;
using System.Text.Json;
using Jellyfin.Plugin.ResolutionSelector.Helpers;
using MediaBrowser.Model.Tasks;
using Microsoft.Extensions.Logging;

namespace Jellyfin.Plugin.ResolutionSelector.Services;

/// <summary>
/// Registers the <c>index.html</c> transformation once the server has started and every plugin is loaded.
/// </summary>
public class FileTransformationStartupTask : IScheduledTask
{
    /// <summary>
    /// The stable id of our transformation. File Transformation ignores repeated registrations of the same id.
    /// </summary>
    internal const string TransformationId = "fd9e0acc-13b8-40b2-a4dc-236d8f9a18c9";

    /// <summary>
    /// The pattern to register under. File Transformation runs only the first matching pattern and prefers an
    /// exact file name, so this must be the literal name other plugins use. With a regular expression such as
    /// <c>index\.html$</c> our callback would silently never run next to, for example, Plugin Pages.
    /// </summary>
    internal const string FileNamePattern = "index.html";

    private const string PluginInterfaceTypeName = "Jellyfin.Plugin.FileTransformation.PluginInterface";

    private readonly ILogger<FileTransformationStartupTask> _logger;

    /// <summary>
    /// Initializes a new instance of the <see cref="FileTransformationStartupTask"/> class.
    /// </summary>
    /// <param name="logger">The logger.</param>
    public FileTransformationStartupTask(ILogger<FileTransformationStartupTask> logger)
    {
        _logger = logger;
    }

    /// <inheritdoc />
    public string Name => "Resolution Selector Startup";

    /// <inheritdoc />
    public string Key => "Jellyfin.Plugin.ResolutionSelector.Startup";

    /// <inheritdoc />
    public string Description => "Registers the resolution selector with the File Transformation plugin.";

    /// <inheritdoc />
    public string Category => "Startup Services";

    /// <inheritdoc />
    public Task ExecuteAsync(IProgress<double> progress, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(progress);

        var assembly = AssemblyLoadContext.All
            .SelectMany(context => context.Assemblies)
            .FirstOrDefault(candidate => candidate.FullName?.Contains(".FileTransformation", StringComparison.Ordinal) ?? false);

        var status = Register(assembly);
        RegistrationStatus.Current = status;

        if (status.TransformationRegistered)
        {
            _logger.LogInformation("Registered with File Transformation");
        }
        else
        {
            _logger.LogError("The resolution selector is not active: {Reason}", status.LastError);
        }

        progress.Report(100);
        return Task.CompletedTask;
    }

    /// <inheritdoc />
    public IEnumerable<TaskTriggerInfo> GetDefaultTriggers()
    {
        yield return new TaskTriggerInfo { Type = TaskTriggerInfoType.StartupTrigger };
    }

    /// <summary>
    /// Builds the registration payload.
    /// </summary>
    /// <returns>The payload as JSON.</returns>
    internal static string BuildPayload()
    {
        return JsonSerializer.Serialize(new Dictionary<string, string?>
        {
            ["id"] = TransformationId,
            ["fileNamePattern"] = FileNamePattern,
            ["callbackAssembly"] = typeof(TransformationPatches).Assembly.FullName,
            ["callbackClass"] = typeof(TransformationPatches).FullName,
            ["callbackMethod"] = nameof(TransformationPatches.TransformIndexHtml)
        });
    }

    /// <summary>
    /// Registers the transformation with the given File Transformation assembly.
    /// </summary>
    /// <param name="assembly">The File Transformation assembly, or <c>null</c> if it is not loaded.</param>
    /// <returns>The outcome.</returns>
    internal static RegistrationStatus Register(Assembly? assembly)
    {
        if (assembly is null)
        {
            return new RegistrationStatus(false, false, "The File Transformation plugin is not installed or not enabled.");
        }

        try
        {
            var registerMethod = assembly.GetType(PluginInterfaceTypeName)?.GetMethod("RegisterTransformation")
                ?? throw new MissingMethodException(PluginInterfaceTypeName, "RegisterTransformation");

            // File Transformation has its own copy of Newtonsoft.Json in another load context. Parsing with the
            // parameter's own JObject type avoids passing it a JObject that only looks identical.
            var payloadType = registerMethod.GetParameters()[0].ParameterType;
            var parseMethod = payloadType.GetMethod("Parse", [typeof(string)])
                ?? throw new MissingMethodException(payloadType.FullName, "Parse");

            registerMethod.Invoke(null, [parseMethod.Invoke(null, [BuildPayload()])]);
            return new RegistrationStatus(true, true, null);
        }
        catch (Exception ex)
        {
            var cause = ex is TargetInvocationException { InnerException: { } inner } ? inner : ex;
            return new RegistrationStatus(true, false, $"{cause.GetType().Name}: {cause.Message}");
        }
    }
}
