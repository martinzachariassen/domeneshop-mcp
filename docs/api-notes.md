# Undocumented Domeneshop API behaviour

How the live API behaves where Domeneshop's published OpenAPI spec is silent or says
something else. The server relies on this:

- The spec documents seven record types; `ANAME`, `CAA`, `DS` and `NS` work too,
  as the record validation in
  [domeneshop.js](https://github.com/domeneshop/domeneshop.js) and
  [python-domeneshop](https://github.com/domeneshop/python-domeneshop) shows.
- `GET /invoices` accepts a `status` filter, which domeneshop.js uses.
- `POST /forwards/` answers `201` with an empty body and names the new forward
  only in the `Location` header.
- `GET /dyndns/update` answers `204` with no body rather than JSON, so the
  client does not try to decode it.
- `PUT /forwards/{host}` answers `204` with no body, not `200` with the forward.
- `GET`, `PUT` and `DELETE /forwards/{host}` answer `404` when the host contains
  a hyphen (e.g. `my-app`), although such forwards can be created and are
  listed. `get_forward` falls back to the list; `update_forward` and
  `delete_forward` cannot, and say so: change or delete those forwards in the
  Domeneshop control panel.
- MX and SRV records return `priority`, `weight` and `port` as strings; the
  client converts them to numbers.
- `PUT /domains/{domainId}/dns/{recordId}` answers `412` (`record:illegalChange`)
  when the host or type differs from the stored one, even if only in capitals or
  `å` for its punycode. Tools that change a record send the stored spelling;
  `patch_dns_record` and `update_dns_record` refuse a real change before sending it.
- The `host` filter on `GET /domains/{domainId}/dns` only finds the exact stored
  spelling: capitals matter, and a name with `æ`, `ø` or `å` is stored and found as
  punycode (`xn--…`). Hosts keep the capitals they were created with. Tools that look
  for an existing record compare hosts themselves.
- The same record can be created twice, and becomes two records.
  `create_dns_record` refuses a duplicate.
- `TXT` values of 300 characters, in several quoted parts or with quotes inside are
  stored unchanged, so the client does not split or escape them.
- A null MX (`data: "."`, `priority: 0`) is accepted.
- Text comes back encoded twice as UTF-8: `å` in a `TXT` value or a forward's URL is
  stored and published correctly, but returned as `Ã¥`. Writing that back damages the
  stored value, so the client decodes it when reading.
- `GET /dyndns/update` does not decode `%2C` and `%3A`, and answers `404`. The client
  sends commas and colons as they are, or lists and IPv6 addresses would fail.
- A `PUT` on a DNS record without `ttl` keeps the stored one.
- `ANAME` is only accepted on the domain itself (`@`); a subdomain gets `400`
  (`record:invalid`), so the server refuses it first.
- Hostnames in `data` come back with a final dot (`example.com.`).
- Credit notes have `type: "credit_note"`; the spec spells it `credit_node`.

The client is tested against a stored copy of the published spec, with an overlay for
the record types, request bodies and responses that differ (see `test/contract/`). A
weekly workflow flags any change to the published spec.

`npm run test:e2e` checks the tools against the live API and prints its answers to the
open questions above. It was last run in January 2027. See
[CONTRIBUTING.md](../CONTRIBUTING.md) for how to run it.
