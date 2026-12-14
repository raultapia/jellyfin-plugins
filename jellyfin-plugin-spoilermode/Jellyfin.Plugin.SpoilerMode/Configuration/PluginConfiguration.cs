using MediaBrowser.Model.Plugins;

namespace Jellyfin.Plugin.SpoilerMode.Configuration;

public class PluginConfiguration : BasePluginConfiguration
{
    public bool Enabled { get; set; } = true;

    public bool BlurImages { get; set; } = true;

    public bool BlurOverview { get; set; } = true;

    public bool BlurTitles { get; set; }

    public bool RevealOnClick { get; set; } = true;
}
