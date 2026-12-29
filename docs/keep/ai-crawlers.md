# How to keep the AI crawlers of a robots.txt up to date

The project [ai.robots.txt](https://github.com/ai-robots-txt/ai.robots.txt) lists the crawlers and agents of AI companies. The [versions kept](https://changedon.com/ia-robots-liste/) show 2 names added on 17 December 2026. A `robots.txt` copied before does not name them.

## Have the list watched

```
# changedon: ai-robots
User-agent: CCBot
User-agent: ClaudeBot
User-agent: GPTBot
# changedon: end
Disallow: /
```

Then add [the workflow](../action.md#the-workflow-with-pull-requests). The first time, tick "Allow GitHub Actions to create and approve pull requests" in Settings > Actions > General. The pull request adds the names that are missing, written as your lines are, and takes out those that left the list.

**It is the whole list or nothing.** The list has over 200 names, search assistants among them. If you want to block some and let others in, do not mark it: choose your names by hand.

A `robots.txt` asks, it does not block: a crawler can ignore it.

## Read the publisher yourself

The project publishes [a `robots.txt` ready to copy](https://raw.githubusercontent.com/ai-robots-txt/ai.robots.txt/main/robots.txt) and announces its releases in a feed. If your site is built by a script, it can fetch that file at each build.
