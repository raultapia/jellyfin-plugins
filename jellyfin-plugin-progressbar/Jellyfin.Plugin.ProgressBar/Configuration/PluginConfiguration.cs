using MediaBrowser.Model.Plugins;

namespace Jellyfin.Plugin.ProgressBar.Configuration;

public class PluginConfiguration : BasePluginConfiguration
{
    public bool Enabled { get; set; } = true;

    public bool ShowSeasonLabels { get; set; } = true;

    public bool ShowSummary { get; set; } = true;

    public bool IncludeSpecials { get; set; }

    public bool IncludeMissingEpisodes { get; set; } = true;

    public bool ClickToNavigate { get; set; } = true;
}
