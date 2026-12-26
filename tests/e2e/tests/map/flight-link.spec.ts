import { airportsFactory } from '@test/factories/airports';
import { flightsFactory } from '@test/factories/flights';
import { usersFactory } from '@test/factories/users';
import { JFK, LHR } from '@test/fixtures/airports';
import { signIn } from '@test/helpers/auth';
import { expect, test } from '@test/index';

test("a flight link opens your own flight, but not someone else's", async ({
  page,
}) => {
  const { user } = await usersFactory.create();
  const { user: other } = await usersFactory.create();
  const { airport: from } = await airportsFactory.getOrCreate(JFK);
  const { airport: to } = await airportsFactory.getOrCreate(LHR);
  const create = async (userId: string) => {
    const { flight } = await flightsFactory.create({
      userId,
      date: '2024-01-15',
      fromId: from.id,
      toId: to.id,
    });
    return flight.id;
  };
  const own = await create(user.id);
  const foreign = await create(other.id);
  await signIn(page, user);
  const details = page.getByRole('button', { name: 'Open route details' });

  await page.goto(`/?flight=${own}`);
  await expect(details).toBeVisible();
  await expect(page).toHaveURL('/');

  await page.goto(`/?flight=${foreign}`);
  await expect(page.getByText('Flight not found')).toBeVisible();
  await expect(details).toBeHidden();
});
