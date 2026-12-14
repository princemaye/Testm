
const { keith } = require('../commandHandler');

keith({
  pattern: "inapp",
  aliases: ["signup","inappsignup"],
  category: "Tools",
  description: "Trigger in-app signup card",
  filename: __filename
}, async (from, client, { reply, mek }) => {
  try {
    const options = {
      text: '📝 *Sign up in-app to continue*',
      title: '🤖 MyBot',
      subtitle: 'v1.0',
      footer: '⚡ In-app signup'
    };
    const fallbackText = `${options.text}\n\n${options.title}\n${options.footer}`;
    // Primary path: the exact invocation that worked on npm keithbaileys --
    // a direct client.sendInappSignup call, no sendMessage attempt before
    // it. The previous sendMessage-first version was the bug:
    // keithbaileys2's sendMessage native-flow path resolves even when
    // WhatsApp drops the card, so the command marked itself "delivered"
    // and never reached sendInappSignup or the text fallback. Plain text
    // is kept only as a fallback for when sendInappSignup itself throws.
    try {
      if (typeof client.sendInappSignup !== 'function') {
        throw new Error('client.sendInappSignup is not available');
      }
      await client.sendInappSignup(from, options);
    } catch (signupErr) {
      console.error("inappsignup sendInappSignup error:", signupErr);
      await reply(fallbackText);
    }

  } catch (err) {
    console.error("inappsignup error:", err);
    await reply("\u274c Sorry, that command failed. Please try again.");
  }
});
