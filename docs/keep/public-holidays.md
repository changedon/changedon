# How to keep public holidays up to date in your code

Most are known years ahead. Some are added late: in England and Wales, 19 September 2022 for the funeral of Queen Elizabeth II, and 8 May 2023 for the coronation of King Charles III ([list kept](https://changedon.com/uk-jours-feries/), published by [GOV.UK](https://www.gov.uk/bank-holidays)).

## Have the list of a year watched

```js
const HOLIDAYS_FR_2027 = [
	// changedon: public-holidays-fr/2027
	'2027-01-01',
	'2027-03-29',
	'2027-05-01',
	'2027-05-06',
	'2027-05-08',
	'2027-05-17',
	'2027-07-14',
	'2027-08-15',
	'2027-11-01',
	'2027-11-11',
	'2027-12-25',
	// changedon: end
];
```

For England and Wales: `public-holidays-england-and-wales/2027`. Then add [the workflow](../action.md#the-workflow-with-pull-requests). The first time, tick "Allow GitHub Actions to create and approve pull requests" in Settings > Actions > General. A pull request adds the day that is missing and takes out the one that is gone.

Two countries have such a list today. For another one, [ask for it](https://github.com/changedon/changedon/issues/new/choose).

## What to know before you copy

- The French list is the one of metropolitan France. Alsace and Moselle have two more days, and each overseas territory has its own.
- When 25 December falls on a Saturday, as in 2027, the list of England and Wales gives the substitute day, 27 December.

## Read the publisher yourself

GOV.UK gives [a JSON file](https://www.gov.uk/bank-holidays.json), and France [an API](https://calendrier.api.gouv.fr/jours-feries/metropole.json). A program with a network can read them.
