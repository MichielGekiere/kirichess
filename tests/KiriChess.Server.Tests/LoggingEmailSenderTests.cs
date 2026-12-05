using KiriChess.Server.Infrastructure.Email;
using Microsoft.Extensions.Logging;

namespace KiriChess.Server.Tests;

/// <summary>
/// The fallback sender's body is a live confirmation/reset link. It must reach the log only when
/// someone opted in (Development, or Email:LogBodies=true for the E2E stack), never by default on a
/// deploy that merely has no provider key, staging included.
/// </summary>
public sealed class LoggingEmailSenderTests
{
    private static readonly EmailMessage Reset = new(
        "player@example.com",
        "Reset your KiriChess password",
        "Reset it here: https://kirichess.com/reset-password?token=SECRET-TOKEN",
        "<p>html</p>");

    private static IReadOnlyCollection<string> Send(bool logBodies)
    {
        using var provider = new CapturingLoggerProvider();
        using var factory = LoggerFactory.Create(b => b.AddProvider(provider));
        var sender = new LoggingEmailSender(factory.CreateLogger<LoggingEmailSender>(), logBodies);

        sender.SendAsync(Reset).GetAwaiter().GetResult();
        return provider.Messages;
    }

    [Fact]
    public void Withholds_recipient_and_body_by_default()
    {
        var line = Assert.Single(Send(logBodies: false));

        Assert.Contains(Reset.Subject, line);
        Assert.DoesNotContain("SECRET-TOKEN", line);
        Assert.DoesNotContain(Reset.ToEmail, line);
    }

    [Fact]
    public void Logs_recipient_and_body_when_opted_in()
    {
        // The E2E fixture (e2e/fixtures/stack.ts) depends on exactly this: the address and the link
        // on one log line.
        var line = Assert.Single(Send(logBodies: true));

        Assert.Contains(Reset.ToEmail, line);
        Assert.Contains("SECRET-TOKEN", line);
    }
}
