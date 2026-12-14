using System;
using System.IO;
using System.Reflection;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Logging;

namespace Jellyfin.Plugin.PreviouslyOn.Web;

public class PreviouslyOnStartupFilter : IStartupFilter
{
    public Action<IApplicationBuilder> Configure(Action<IApplicationBuilder> next)
    {
        return app =>
        {
            app.UseMiddleware<WebInjectionMiddleware>();
            next(app);
        };
    }
}

public class WebInjectionMiddleware
{
    private const string ScriptPath = "/PreviouslyOn/script.js";
    private const string Marker = "<!-- PreviouslyOn -->";

    private static readonly Regex IndexPath = new(@"/web/?(index\.html)?$", RegexOptions.IgnoreCase | RegexOptions.Compiled);

    private static string? _scriptBody;

    private readonly RequestDelegate _next;
    private readonly ILogger<WebInjectionMiddleware> _logger;

    public WebInjectionMiddleware(RequestDelegate next, ILogger<WebInjectionMiddleware> logger)
    {
        _next = next;
        _logger = logger;
    }

    public async Task InvokeAsync(HttpContext context)
    {
        var path = context.Request.Path.Value ?? string.Empty;
        var enabled = Plugin.Instance?.Configuration.Enabled ?? false;

        if (path.EndsWith(ScriptPath, StringComparison.OrdinalIgnoreCase) && HttpMethods.IsGet(context.Request.Method))
        {
            await ServeScriptAsync(context).ConfigureAwait(false);
            return;
        }

        if (!enabled || !HttpMethods.IsGet(context.Request.Method) || !IndexPath.IsMatch(path))
        {
            await _next(context).ConfigureAwait(false);
            return;
        }

        context.Request.Headers.Remove("Accept-Encoding");
        context.Request.Headers.Remove("If-None-Match");
        context.Request.Headers.Remove("If-Modified-Since");

        var originalBody = context.Response.Body;
        using var buffer = new MemoryStream();
        context.Response.Body = buffer;
        try
        {
            await _next(context).ConfigureAwait(false);
        }
        finally
        {
            context.Response.Body = originalBody;
        }

        buffer.Position = 0;
        var isHtml = context.Response.StatusCode == StatusCodes.Status200OK
                     && (context.Response.ContentType ?? string.Empty).Contains("text/html", StringComparison.OrdinalIgnoreCase)
                     && string.IsNullOrEmpty(context.Response.Headers.ContentEncoding);

        if (!isHtml)
        {
            await buffer.CopyToAsync(originalBody).ConfigureAwait(false);
            return;
        }

        string html;
        using (var reader = new StreamReader(buffer, Encoding.UTF8, true, 4096, leaveOpen: true))
        {
            html = await reader.ReadToEndAsync().ConfigureAwait(false);
        }

        var bodyEnd = html.LastIndexOf("</body>", StringComparison.OrdinalIgnoreCase);
        if (bodyEnd >= 0 && !html.Contains(Marker, StringComparison.Ordinal))
        {
            var version = typeof(Plugin).Assembly.GetName().Version?.ToString() ?? "1";
            var tag = Marker + "<script defer src=\"../PreviouslyOn/script.js?v=" + version + "\"></script>";
            html = html.Insert(bodyEnd, tag);
        }

        var bytes = Encoding.UTF8.GetBytes(html);
        context.Response.ContentLength = bytes.Length;
        context.Response.Headers.Remove("ETag");
        context.Response.Headers.Remove("Last-Modified");
        await originalBody.WriteAsync(bytes).ConfigureAwait(false);
    }

    private async Task ServeScriptAsync(HttpContext context)
    {
        var config = Plugin.Instance?.Configuration;
        var header = config?.HeaderFormat;
        if (string.IsNullOrWhiteSpace(header))
        {
            header = "{code}: {title}";
        }

        var settings = new
        {
            Enabled = config?.Enabled ?? false,
            HeaderFormat = header,
            IncludeSummary = config?.IncludeSummary ?? true,
            MaxSummaryLength = config?.MaxSummaryLength ?? 400,
            CrossSeasons = config?.CrossSeasons ?? true,
            IncludeSpecials = config?.IncludeSpecials ?? false,
            UseMissingEpisodes = config?.UseMissingEpisodes ?? true
        };

        var js = "window.PreviouslyOnConfig = " + JsonSerializer.Serialize(settings) + ";\n" + GetScriptBody();
        var bytes = Encoding.UTF8.GetBytes(js);

        context.Response.StatusCode = StatusCodes.Status200OK;
        context.Response.ContentType = "application/javascript; charset=utf-8";
        context.Response.Headers.CacheControl = "no-cache";
        context.Response.ContentLength = bytes.Length;
        await context.Response.Body.WriteAsync(bytes).ConfigureAwait(false);
    }

    private string GetScriptBody()
    {
        if (_scriptBody is not null)
        {
            return _scriptBody;
        }

        var name = typeof(Plugin).Namespace + ".Web.previouslyon.js";
        using var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream(name);
        if (stream is null)
        {
            _logger.LogError("PreviouslyOn: embedded resource {Name} not found", name);
            return string.Empty;
        }

        using var reader = new StreamReader(stream, Encoding.UTF8);
        _scriptBody = reader.ReadToEnd();
        return _scriptBody;
    }
}
