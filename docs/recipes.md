# Recipes

Common tasks, and what to ask for. You can use your own words, in Norwegian too.
Replace `example.no` with your domain.

These change live settings, so read what your app shows you before you approve it.

## Connect a domain to a website

Most website services tell you which DNS records to add. Paste them in:

> My website host says example.no needs an A record for @ with 192.0.2.10, and
> www as a CNAME to sites.example.com. Show me what is there now, then set it up.

Use the values from your own provider. The ones above are made up.

**GitHub Pages, on a subdomain**

1. On GitHub, go to the repository's **Settings → Pages**, and enter
   `blog.example.no` under **Custom domain**. Do this first, so nobody else can
   claim the address.
2. Ask:

   > Point blog.example.no to my GitHub Pages site, your-name.github.io

   Use only `your-name.github.io`, without the repository name.
3. Turn on **Enforce HTTPS** on GitHub when it becomes available. That can take up
   to 24 hours. See
   [GitHub's guide](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site).

## Prove that you own a domain

> Add this TXT record to example.no: google-site-verification=abc123

The record is added next to the TXT records you already have.

## Set up or check email

> Is email set up correctly for example.no?

The assistant checks MX, SPF, DKIM and DMARC, and explains what is missing. To
check everything, ask about *all my domains*.

To set up a new provider, paste the records it gives you:

> Set up these email records for example.no: …

If you are changing provider, ask to see the old MX and SPF records first. Mixing
old and new ones is a common reason for lost email. The check looks at what is
stored at Domeneshop. It doesn't send a test email or look inside other
providers' records.

## Forward an address

> Forward old.example.no to https://example.no

Forwards for names with a hyphen, such as `my-shop`, can be created, but must be
changed or deleted in the Domeneshop control panel. That is a limitation in
Domeneshop's API.

## Point a name at your home connection

> Update home.example.no to my current IP address

This sets it once. To keep it updated, use your router or a small scheduled
program, since an assistant only acts when you ask.

## Prepare a move

> Lower the TTL to 5 minutes on the A record for www.example.no

The TTL says how long others may remember the old address, so lower it well before
you move:

```mermaid
flowchart TD
  accTitle: Lowering the TTL before a move
  accDescr: First lower the TTL to 5 minutes. Wait at least as long as the old TTL, usually an hour. Then change the address, and visitors follow within minutes. Finally raise the TTL again.
  lower[Lower the TTL<br/>to 5 minutes] -- "wait as long as the old TTL,<br/>usually an hour" --> change[Change the address]
  change -- "visitors follow<br/>within minutes" --> raise[Raise the TTL again]
```

## Move to a new server

> Which of my names point to 192.0.2.1?

The assistant looks through all your domains. Check the list, and then:

> Change all of those to 192.0.2.50

This is one change per record, so let it finish and ask the first question again
to confirm that none are left.

## Keep track of domains and invoices

> Which of my domains renew in the next three months?

> List my unpaid Domeneshop invoices

## Tidy up

> List the DNS records for example.no, and point out any that look unused. Don't
> change anything.

The assistant can only guess what is in use. Keep the list, and delete one record
at a time, so it is easy to see what to put back.

## Undo a change

> That was wrong. Put the record back the way it was.

This works in the same chat, where the assistant can still see the old values.
