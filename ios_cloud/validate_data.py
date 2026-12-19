"""Validate the generated cloud statement data.json (read-only).

Checks that the period ends today, all derived labels agree with the dates, and
the running balance is consistent with the transaction amounts. The generator
(gen_data.py) is the single source of truth; this script never writes anything.
"""
import argparse
import json
from datetime import date, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parent
MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
          'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
HISTORY_DAYS = 195
START_BALANCE = 24150.80


def fmt(d):
    return '%02d %s, %d' % (d.day, MONTHS[d.month - 1], d.year)


def check(condition, errors, message):
    if not condition:
        errors.append(message)


def validate(data, today):
    errors = []
    check(isinstance(data, dict), errors, 'top level is not an object')
    if errors:
        return errors

    check(data.get('schema') == 1, errors, 'schema must be 1')
    check(data.get('app') == 'com.example.bank', errors, 'app must be com.example.bank')
    check(data.get('currency') == 'USD', errors, 'currency must be USD')

    generated = data.get('generatedOn')
    check(generated == today.isoformat(), errors,
          'generatedOn=%r, expected %s' % (generated, today.isoformat()))
    check(data.get('generatedOnLabel') == 'Generated on the ' + fmt(today), errors,
          'generatedOnLabel does not match generatedOn')
    check(data.get('year') == today.year, errors, 'year does not match generatedOn')
    check(data.get('currentMonth') == '%s %d' % (MONTHS[today.month - 1], today.year),
          errors, 'currentMonth does not match generatedOn')

    period = data.get('period') or {}
    start = today - timedelta(days=HISTORY_DAYS)
    expected_period = {
        'from': start.isoformat(),
        'fromLabel': fmt(start),
        'to': today.isoformat(),
        'toLabel': fmt(today),
        'label': '%s to %s' % (fmt(start), fmt(today)),
    }
    for key, expected in expected_period.items():
        check(period.get(key) == expected, errors,
              'period.%s=%r, expected %r' % (key, period.get(key), expected))

    tx = data.get('transactions')
    check(isinstance(tx, list) and len(tx) > 0, errors, 'transactions must be a non-empty list')
    if not isinstance(tx, list) or not tx:
        return errors
    check(data.get('count') == len(tx), errors,
          'count=%r but transactions has %d items' % (data.get('count'), len(tx)))

    dates = [t.get('date') for t in tx]
    check(all(isinstance(d, str) for d in dates), errors, 'every transaction needs a date')
    check(dates == sorted(dates, reverse=True), errors,
          'transactions are not in reverse chronological order')
    check(dates[0] == today.isoformat(), errors,
          'newest transaction is %r, expected %s' % (dates[0], today.isoformat()))
    check(all(start.isoformat() <= d <= today.isoformat() for d in dates),
          errors, 'transaction dates fall outside the statement period')
    check(sum(1 for d in dates if d == today.isoformat()) >= 1, errors,
          'no transaction on the generatedOn date')

    total = data.get('totalBalance')
    check(isinstance(total, (int, float)), errors, 'totalBalance must be a number')
    if not isinstance(total, (int, float)):
        return errors

    expected_balance = round(total, 2)
    for i, t in enumerate(tx):
        check(t.get('currency') == 'USD', errors,
              'transaction %d: currency must be USD' % i)
        check(isinstance(t.get('name'), str) and bool(t.get('name')), errors,
              'transaction %d: missing name' % i)
        check(isinstance(t.get('category'), str) and bool(t.get('category')), errors,
              'transaction %d: missing category' % i)
        amount = t.get('amount')
        balance = t.get('balance')
        check(isinstance(amount, (int, float)) and amount != 0, errors,
              'transaction %d: amount must be a non-zero number' % i)
        check(isinstance(balance, (int, float)), errors,
              'transaction %d: balance must be a number' % i)
        if not all(isinstance(v, (int, float)) for v in (amount, balance)):
            continue
        check(abs(balance - expected_balance) <= 0.011, errors,
              'transaction %d: balance %.2f, expected %.2f' % (i, balance, expected_balance))
        check(t.get('dateLabel') == fmt(date.fromisoformat(t['date'])), errors,
              'transaction %d: dateLabel does not match date' % i)
        expected_balance = round(balance - amount, 2)

    check(abs(expected_balance - START_BALANCE) <= 0.011, errors,
          'balance chain ends at %.2f, expected start balance %.2f' %
          (expected_balance, START_BALANCE))
    return errors


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--data', default=str(ROOT / 'data.json'),
                        help='path to data.json (default: next to this script)')
    parser.add_argument('--date', default=date.today().isoformat(),
                        help='expected "today" as YYYY-MM-DD (default: system date)')
    args = parser.parse_args()

    path = Path(args.data)
    if not path.is_file():
        print('FAIL: %s does not exist' % path)
        raise SystemExit(1)
    try:
        data = json.loads(path.read_text(encoding='utf-8'))
        today = date.fromisoformat(args.date)
    except (ValueError, OSError) as exc:
        print('FAIL: cannot read %s: %s' % (path, exc))
        raise SystemExit(1)

    errors = validate(data, today)
    if errors:
        print('FAIL: %s (%d problem(s))' % (path, len(errors)))
        for err in errors:
            print('  - ' + err)
        raise SystemExit(1)

    print('PASS: %s' % path)
    print('  generatedOn=%s  period=%s' % (data['generatedOn'], data['period']['label']))
    print('  transactions=%d  totalBalance=%.2f' % (data['count'], data['totalBalance']))


if __name__ == '__main__':
    main()
