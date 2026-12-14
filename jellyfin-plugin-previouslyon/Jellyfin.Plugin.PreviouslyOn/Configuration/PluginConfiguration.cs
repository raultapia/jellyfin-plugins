using MediaBrowser.Model.Plugins;

namespace Jellyfin.Plugin.PreviouslyOn.Configuration;

public class PluginConfiguration : BasePluginConfiguration
{
    public bool Enabled { get; set; } = true;

    public string HeaderFormat { get; set; } = "{code}: {title}";

    public bool IncludeSummary { get; set; } = true;

    public int MaxSummaryLength { get; set; } = 400;

    public bool CrossSeasons { get; set; } = true;

    public bool IncludeSpecials { get; set; }

    public bool UseMissingEpisodes { get; set; } = true;
}
