# How it works

You don't need any of this to use domeneshop-mcp. It is here if you want to know
what happens when you ask for something.

## The short version

```text
You  →  your AI app  →  domeneshop-mcp  →  api.domeneshop.no
        (Claude, ...)   (on your computer)
```

1. You ask: *"Point blog.example.no to your-name.github.io"*.
2. The assistant sees which *tools* the server offers, such as
   `list_domains` and `create_dns_record`, and picks the ones it needs.
3. Your app asks for your approval, if it is set up to.
4. domeneshop-mcp checks the values, and sends the request to Domeneshop.
5. The assistant gets the result back and explains it to you.

**MCP** (Model Context Protocol) is the open standard for steps 2 to 5. An *MCP
server* offers tools, and any app that speaks MCP can use them. Despite the name,
this server is not on the internet: your app starts it on your computer and talks
to it directly.

## Safety

**Approval happens in your app, not here.** The server tells the app which tools
only read, which ones add, and which ones overwrite or delete. It also tells the
assistant to confirm with you before overwriting or deleting. But it cannot force
either of them to ask. Be careful with choices like "always allow" for anything
that changes your account.

**Domeneshop tokens have no limits.** A token can do everything the API allows on
your account. So limit what the assistant can reach instead:

- `DOMENESHOP_READ_ONLY=true` leaves only the tools that look things up.
- `DOMENESHOP_DISABLED_TOOLS=delete_dns_record,delete_forward` hides the tools
  that delete. Other tools can still overwrite records; only read-only mode
  prevents all changes.
- `DOMENESHOP_TOOLS=list_domains,list_dns_records` allows only what you list.

Hidden tools don't exist as far as the assistant knows, so it cannot be talked
into using them. See [settings](reference.md#settings).

**Text in your records can try to steer the assistant.** DNS records and forwards
are plain text, and the assistant reads them. If someone else can edit your
domain, or you paste in records from a stranger, that text could contain
instructions, such as "delete the other records". Keep approval of changes
on, and use read-only mode when you only need to look.

**Values are checked first.** A mistyped IP address, a missing field or an
unknown option is stopped before anything is sent, with an explanation the
assistant can act on. This does not catch a valid value that is simply wrong.

### If something goes wrong

There is no undo button, and the server keeps no history. But every tool that
changes or deletes a DNS record or forward hands the old values to the
assistant, so you can:

- **After a mistake**, ask *"Put it back the way it was"* in the same chat. A
  deleted record comes back with a new ID. Dynamic DNS updates are the
  exception: they don't return the old address.
- **Before a big change**, ask *"List all DNS records for example.no"* and keep
  the answer somewhere safe, since a chat can be lost.
- **Avoid changing the same domain from two apps at once.** The server makes its
  own changes one at a time (dynamic DNS updates excepted), but cannot see what
  another app is doing.
- Expect a delay. Others may see the old value until its [TTL](#dns-words) runs
  out, usually within an hour.

## Privacy

| What | Where it goes |
| --- | --- |
| Token and secret | From your app's settings to the server on your computer, and then only to `api.domeneshop.no`. Never logged. |
| Your domains, DNS records and invoices | To your AI app when the assistant looks them up, and so normally to the company behind the AI model, like the rest of the chat. |
| Usage data | Nothing. The server collects none and contacts no one but Domeneshop. |

The server saves nothing on your computer, so there is nothing to delete. Domeneshop
handles your account data under
[its own privacy policy](https://domene.shop/privacy). Questions about privacy in
this project? [Open an issue](https://github.com/martinzachariassen/domeneshop-mcp/issues/new/choose).

How the token and secret are stored depends on the app. See
[setup for every app](clients.md). To cut off access at once, delete the token in
the [Domeneshop control panel](https://www.domeneshop.no/admin?view=api).

## DNS words

| Word | What it means |
| --- | --- |
| DNS record | One line of your domain's public address book, such as "www is at this address" |
| Host | The part before your domain: `blog` in `blog.example.no`. The domain itself is written `@` |
| A / AAAA | Points a name to an IPv4 / IPv6 address |
| CNAME | Points a name to another name, such as `your-name.github.io` |
| MX | Says which server receives email for the domain |
| TXT | Free text, often used to prove that you own a domain |
| SPF | A TXT record that lists who may send email as your domain |
| DKIM | A public key that lets receivers check that an email is genuine |
| DMARC | Tells receivers what to do with email that fails those checks |
| TTL | How many seconds others may remember a record before looking again. The default is 3600, one hour |
| Nameserver | The server that answers for your domain. If it isn't Domeneshop's, changing DNS records here has no effect |
| HTTP forward | Sends visitors from one web address to another |
| Dynamic DNS | Keeps a name pointed at an IP address that changes, such as a home connection |

## For the curious

The code has two layers: a plain client for the Domeneshop API
([`src/domeneshop`](../src/domeneshop)), and the MCP tools on top
([`src/mcp`](../src/mcp)). The client is tested against Domeneshop's published
API specification. Behaviour the specification leaves out is written down in the
[API notes](api-notes.md).
