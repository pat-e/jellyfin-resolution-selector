using Newtonsoft.Json.Linq;

// Same type name and signature as the real plugin, which the startup task finds through reflection.
namespace Jellyfin.Plugin.FileTransformation;

public static class PluginInterface
{
    public static List<JObject> Registered { get; } = [];

    public static Exception? Failure { get; set; }

    public static void RegisterTransformation(JObject payload)
    {
        if (Failure is not null)
        {
            throw Failure;
        }

        Registered.Add(payload);
    }
}
