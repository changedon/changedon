# Mark a list

For a list your code copied: the crawlers of a `robots.txt`, the public holidays of a year, the VAT rates of the EU.

A list takes the same mark, and a second one where it ends:

```
# changedon: ai-robots
User-agent: CCBot
User-agent: GPTBot
# changedon: end
```

The pull request adds the missing items and takes out those that are gone, written as the lines already there. It names them.

| Name | List |
| --- | --- |
| `ai-robots` | [AI crawlers and agents](https://changedon.com/ia-robots-liste/), over 200 names |
| `googlebot-ip-ranges` | [Googlebot IP ranges](https://changedon.com/google-googlebot-plages-ip/), IPv4 or IPv6 alone when your list holds one of them |
| `top-level-domains` | [Top-level domains](https://changedon.com/iana-domaines-premier-niveau/) |
| `public-holidays-fr/2027` | [Public holidays in metropolitan France](https://changedon.com/fr-jours-feries/), for the year given |
| `public-holidays-england-and-wales/2027` | [Bank holidays in England and Wales](https://changedon.com/uk-jours-feries/), for the year given |
| `eu-standard-vat-rates` | [Standard VAT rates of the EU](https://changedon.com/ue-taux-tva-27-pays/), one country code and one rate per line: only a rate is corrected |
| `currencies` | [Currency codes](https://changedon.com/eu-op-monnaies-codes/): the codes no longer in use go, none is ever added. In the version after 1.0.6 |

A list is not read in a Markdown file. A list is left as it is, and the job summary says why, when it is not one item per line all written the same way, when it has a single item, when items without quotes are followed by a word, or when more than half of its items are not in the list of the publisher.

The IP ranges of OpenAI, Anthropic and Perplexity are not offered: their terms do not let ChangedOn hand them out.

All the inputs, permissions and versions: [the action](action.md).
