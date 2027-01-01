namespace Jellyfin.Plugin.ResolutionSelector.Services;

/// <summary>
/// Immutable result of the last attempt to register with File Transformation.
/// </summary>
/// <param name="FileTransformationDetected">Whether the File Transformation assembly is loaded.</param>
/// <param name="TransformationRegistered">Whether the transformation was registered.</param>
/// <param name="LastError">The reason registration failed, if it did.</param>
public sealed record RegistrationStatus(
    bool FileTransformationDetected,
    bool TransformationRegistered,
    string? LastError)
{
    private static RegistrationStatus _current = new(false, false, "The startup task has not run yet.");

    /// <summary>
    /// Gets or sets the current status. Swapped as a whole, so readers never see a partial update.
    /// </summary>
    public static RegistrationStatus Current
    {
        get => Volatile.Read(ref _current);
        set => Volatile.Write(ref _current, value);
    }
}
