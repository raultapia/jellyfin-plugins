using MediaBrowser.Model.Plugins;

namespace Jellyfin.Plugin.PlaybackInfo.Configuration;

public class PluginConfiguration : BasePluginConfiguration
{
    public bool Enabled { get; set; } = true;

    public int ShowOnStartSeconds { get; set; } = 10;

    public bool ShowWithControls { get; set; } = true;

    public bool AlwaysVisible { get; set; }

    public bool ShowFileName { get; set; }

    public string Position { get; set; } = "TopLeft";
}
