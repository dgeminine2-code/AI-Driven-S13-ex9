import {after, before, describe, it} from 'node:test';
import assert from 'node:assert/strict';
import {startServer} from './server-helper.js';

function localIsoDate(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

describe('Booking API characterization (pre-refactor)', () => {
  let server;
  before(async () => {
    server = await startServer();
  });
  after(async () => {
    await server.stop();
  });

  it('GET /api/bookings without owner returns all owners sorted by date, startTime, id and filters by owner', async () => {
    const allRes = await server.api('/api/bookings');
    assert.equal(allRes.status, 200);
    const owners = new Set(allRes.body.map((b) => b.owner));
    assert.ok(owners.has('Nam'));
    assert.ok(owners.has('Hà'));

    for (let i = 1; i < allRes.body.length; i += 1) {
      const prev = allRes.body[i - 1];
      const curr = allRes.body[i];
      const prevKey = `${prev.date} ${prev.startTime} ${String(prev.id).padStart(8, '0')}`;
      const currKey = `${curr.date} ${curr.startTime} ${String(curr.id).padStart(8, '0')}`;
      assert.ok(prevKey <= currKey, `Expected sorted order: ${prevKey} <= ${currKey}`);
    }

    const haRes = await server.api(`/api/bookings?owner=${encodeURIComponent('Hà')}`);
    assert.equal(haRes.status, 200);
    assert.ok(haRes.body.length >= 1);
    assert.ok(haRes.body.every((b) => b.owner === 'Hà'));
  });

  it('POST /api/bookings rejects weekly repeat when weeks > 12 or non-integer with 400', async () => {
    for (const weeks of [13, 2.5, '3']) {
      const res = await server.api('/api/bookings', {
        method: 'POST',
        body: JSON.stringify({
          roomId: 1,
          owner: 'Nam',
          title: 'Lặp sai số tuần trên biên',
          date: '2031-03-01',
          startTime: '09:00',
          endTime: '10:00',
          repeatWeekly: true,
          weeks,
        }),
      });
      assert.equal(res.status, 400);
      assert.equal(res.body.error, 'Số tuần lặp phải là số nguyên từ 2 đến 12');
    }
  });

  it('POST /api/bookings returns 409 when all weekly repeat dates conflict even with skipConflicts', async () => {
    for (const date of ['2031-04-05', '2031-04-12']) {
      const res = await server.api('/api/bookings', {
        method: 'POST',
        body: JSON.stringify({
          roomId: 1,
          owner: 'Hà',
          title: 'Chặn hết tuần',
          date,
          startTime: '14:00',
          endTime: '15:00',
        }),
      });
      assert.equal(res.status, 201);
    }

    const blockedAll = await server.api('/api/bookings', {
      method: 'POST',
      body: JSON.stringify({
        roomId: 1,
        owner: 'Nam',
        title: 'Lặp bị chặn hoàn toàn',
        date: '2031-04-05',
        startTime: '14:00',
        endTime: '15:00',
        repeatWeekly: true,
        weeks: 2,
        skipConflicts: true,
      }),
    });
    assert.equal(blockedAll.status, 409);
    assert.equal(blockedAll.body.error, 'Tất cả các tuần được chọn đều đã có lịch đặt');
  });

  it('POST /api/bookings/:id/cancel accepts empty body as single cancel and returns 200 idempotently on second cancel', async () => {
    const createRes = await server.api('/api/bookings', {
      method: 'POST',
      body: JSON.stringify({
        roomId: 2,
        owner: 'Nam',
        title: 'Hủy bằng POST body rỗng',
        date: '2031-05-01',
        startTime: '08:00',
        endTime: '09:00',
      }),
    });
    assert.equal(createRes.status, 201);
    const created = (await server.api('/api/bookings?owner=Nam')).body.find(
      (b) => b.title === 'Hủy bằng POST body rỗng' && b.date === '2031-05-01',
    );
    assert.ok(created);

    const firstCancel = await server.api(`/api/bookings/${created.id}/cancel`, {
      method: 'POST',
      body: '',
    });
    assert.equal(firstCancel.status, 200);
    assert.equal(firstCancel.body.status, 'cancelled');
    assert.deepEqual(firstCancel.body.cancelledIds, [created.id]);

    const secondCancel = await server.api(`/api/bookings/${created.id}/cancel`, {
      method: 'PATCH',
      body: JSON.stringify({scope: 'single'}),
    });
    assert.equal(secondCancel.status, 200);
    assert.equal(secondCancel.body.status, 'cancelled');
    assert.deepEqual(secondCancel.body.cancelledIds, []);
  });

  it('PATCH /api/bookings/:id/cancel with scope following returns 409 when all remaining occurrences already started', async () => {
    const startDate = localIsoDate(-14);
    const seriesRes = await server.api('/api/bookings', {
      method: 'POST',
      body: JSON.stringify({
        roomId: 3,
        owner: 'Nam',
        title: 'Chuỗi hoàn toàn trong quá khứ',
        date: startDate,
        startTime: '08:00',
        endTime: '09:00',
        repeatWeekly: true,
        weeks: 2,
      }),
    });
    assert.equal(seriesRes.status, 201);

    const occs = (await server.api('/api/bookings?owner=Nam')).body.filter(
      (b) => b.seriesId === seriesRes.body.seriesId,
    );
    assert.equal(occs.length, 2);

    const res = await server.api(`/api/bookings/${occs[0].id}/cancel`, {
      method: 'PATCH',
      body: JSON.stringify({scope: 'following'}),
    });
    assert.equal(res.status, 409);
    assert.equal(res.body.error, 'Không thể hủy lịch đã bắt đầu hoặc đã qua');
  });

  it('PATCH /api/bookings/:id/reschedule rejects malformed JSON with 400 and allows moving into a cancelled booking slot', async () => {
    await server.api('/api/bookings', {
      method: 'POST',
      body: JSON.stringify({
        roomId: 3,
        owner: 'Nam',
        title: 'Lịch A sẽ hủy',
        date: '2031-06-01',
        startTime: '10:00',
        endTime: '11:00',
      }),
    });
    await server.api('/api/bookings', {
      method: 'POST',
      body: JSON.stringify({
        roomId: 3,
        owner: 'Nam',
        title: 'Lịch B sẽ đổi giờ',
        date: '2031-06-01',
        startTime: '13:00',
        endTime: '14:00',
      }),
    });

    const list = (await server.api('/api/bookings?owner=Nam')).body;
    const bookingA = list.find((b) => b.title === 'Lịch A sẽ hủy' && b.date === '2031-06-01');
    const bookingB = list.find((b) => b.title === 'Lịch B sẽ đổi giờ' && b.date === '2031-06-01');
    assert.ok(bookingA);
    assert.ok(bookingB);

    const badJson = await server.api(`/api/bookings/${bookingB.id}/reschedule`, {
      method: 'PATCH',
      body: '{bad',
    });
    assert.equal(badJson.status, 400);
    assert.equal(badJson.body.error, 'Dữ liệu không hợp lệ');

    await server.api(`/api/bookings/${bookingA.id}/cancel`, {
      method: 'PATCH',
      body: JSON.stringify({scope: 'single'}),
    });

    const moved = await server.api(`/api/bookings/${bookingB.id}/reschedule`, {
      method: 'PATCH',
      body: JSON.stringify({startTime: '10:00', endTime: '11:00'}),
    });
    assert.equal(moved.status, 200);
    assert.deepEqual(moved.body, {
      ok: true,
      id: bookingB.id,
      startTime: '10:00',
      endTime: '11:00',
    });
  });
});
