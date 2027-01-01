# How it works

You don't need any of this to use domeneshop-mcp. It is here if you want to know
what happens when you ask for something.

## The short version

```mermaid
sequenceDiagram
  accTitle: From question to answer
  accDescr: When the app starts, it asks domeneshop-mcp which tools it has. You ask for a change, the assistant picks a tool, and the app asks for your approval if it is set up to. domeneshop-mcp checks the values and sends the change to Domeneshop. The result comes back, and the assistant explains it to you.
  actor You
  participant App as Your AI app
  participant Server as domeneshop-mcp
  participant API as Domeneshop
  App->>Server: Which tools do you have?
  Server-->>App: create_dns_record, ...
  You->>App: Point blog.example.no to<br/>your-name.github.io
  App->>App: Picks a tool
  opt If your app is set up to ask
    App->>You: OK to add this record?
    You->>App: Yes
  end
  App->>Server: create_dns_record
  Server->>Server: Checks the values
  Server->>API: Adds the record
  API-->>Server: Done
  Server-->>App: The stored record
  App-->>You: Explains the result
```

**MCP** (Model Context Protocol) is the open standard for the middle part. An
*MCP server* offers *tools*, and any app that speaks MCP can use them. Despite the name,
this server is not on the internet: your app starts it on your computer and talks
to it directly.

## Safety

```mermaid
flowchart TD
  accTitle: Which safeguard sits where
  accDescr: domeneshop-mcp offers only the tools your settings allow. The assistant in your AI app picks one. If the app is set up to ask, you approve or refuse. domeneshop-mcp then checks the values, and only valid ones are sent to Domeneshop, where the change is live at once.
  subgraph s1 [domeneshop-mcp]
    tools[Offers only the tools<br/>your settings allow]
  end
  subgraph app [Your AI app]
    pick[The assistant picks a tool] --> ask{Set up<br/>to ask you?}
    ask -- yes --> approve{Do you<br/>approve?}
  end
  subgraph s2 [domeneshop-mcp]
    valid{Are the<br/>values valid?}
  end
  tools --> pick
  ask -- no --> valid
  approve -- yes --> valid
  approve -- no --> stop[Nothing is changed]
  valid -- no --> stop
  valid -- yes --> live[Domeneshop makes<br/>the change, live at once]
```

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
  own changes one at a time, but cannot see what another app is doing.
- Expect a delay. Others may see the old value until its [TTL](#dns-words) runs
  out, usually within an hour.

## Privacy

```mermaid
flowchart TD
  accTitle: Where your information goes
  accDescr: The token and secret go from your app's settings to domeneshop-mcp on your computer, and from there only to Domeneshop. What the assistant looks up goes from Domeneshop through domeneshop-mcp to your AI app, and normally on to the company behind the AI model.
  subgraph computer [On your computer]
    app[Your AI app<br/>and its settings]
    server[domeneshop-mcp]
  end
  api[Domeneshop]
  ai[The company behind<br/>the AI model]
  app -- token and secret --> server
  server -- token and secret --> api
  api -. domains, records, invoices .-> server
  server -. domains, records, invoices .-> app
  app -. the whole chat .-> ai
```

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

**How a name leads to a website or a mailbox.** Domeneshop's nameservers answer with
the records you have stored, and the records say where to go:

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../.github/assets/diagram-dns-lookup-dark.svg">
    <img src="../.github/assets/diagram-dns-lookup-light.svg" alt="Two paths through Domeneshop's nameservers. A visitor to blog.example.no: the A, AAAA or CNAME record says where the website is, and your website opens. An email to you@example.no: the MX record says who receives the email, and your mailbox gets it." width="560">
  </picture>
</p>

**How SPF, DKIM and DMARC work together.** They let whoever receives an email check
that it really comes from your domain:

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../.github/assets/diagram-email-checks-dark.svg">
    <img src="../.github/assets/diagram-email-checks-light.svg" alt="An email arrives that says it is from you@example.no. SPF: was it sent by a server on your list? DKIM: was it signed with your key? DMARC: did at least one of them pass, for your own domain? If yes, it counts as yours. If no, your policy decides: allow, spam or reject." width="560">
  </picture>
</p>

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

The code has two layers, [`src/mcp`](../src/mcp) on top of
[`src/domeneshop`](../src/domeneshop):

```mermaid
flowchart TD
  accTitle: The two layers of the code
  accDescr: Your AI app talks MCP with src/mcp, which holds the tools, checks the input and shapes the results. It calls src/domeneshop, a plain API client that handles login, retries and errors, and talks HTTPS with the Domeneshop API.
  app[Your AI app] <-- MCP --> mcp[src/mcp<br/>tools, input checks, results]
  mcp <--> client[src/domeneshop<br/>login, retries, errors]
  client <-- HTTPS --> api[Domeneshop API]
```

The client is tested against Domeneshop's published
API specification. Behaviour the specification leaves out is written down in the
[API notes](api-notes.md).
