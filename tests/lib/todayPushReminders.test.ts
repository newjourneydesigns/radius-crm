import { describe, expect, it } from 'vitest';
import { partitionTodayData } from '../../lib/todayPushReminders';

const card = (id: string, board_id: string) => ({ id, title: id, due_date: '2026-12-15', due_time: null, board_id });

describe('partitionTodayData', () => {
  it("gives each user only their own boards, cards and leaders' follow-ups", () => {
    const users = [
      { id: 'u1', name: 'Ann' },
      { id: 'u2', name: 'Ben' },
    ];
    const out = partitionTodayData(users, {
      ownedBoards: [
        { id: 'b1', title: 'Ann board', user_id: 'u1' },
        { id: 'b2', title: 'Ben board', user_id: 'u2' },
      ],
      // Ben is assigned a card on Ann's board, and one on a third person's board.
      assignments: [
        { card_id: 'c1', user_id: 'u2' },
        { card_id: 'c3', user_id: 'u2' },
      ],
      ownedCards: [card('c1', 'b1'), card('c2', 'b2')],
      assignedCards: [card('c1', 'b1'), card('c3', 'b9')],
      activeBoards: new Map([['b1', 'Ann board'], ['b2', 'Ben board'], ['b9', 'Other board']]),
      followUps: [
        { id: 1, name: 'Leader A', acpd: 'Ann' },
        { id: 2, name: 'Leader B', acpd: 'Ben' },
      ],
    });

    const ann = out.get('u1')!;
    expect(Array.from(ann.boardMap.keys())).toEqual(['b1']);
    expect(ann.ownedCards.map((c) => c.id)).toEqual(['c1']);
    expect(ann.assignedCards).toEqual([]);
    expect(ann.followUps.map((f) => f.id)).toEqual([1]);

    const ben = out.get('u2')!;
    expect(Array.from(ben.boardMap.keys()).sort()).toEqual(['b1', 'b2', 'b9']);
    expect(ben.ownedCards.map((c) => c.id)).toEqual(['c2']);
    expect(ben.assignedCards.map((c) => c.id)).toEqual(['c1', 'c3']);
    expect(ben.followUps.map((f) => f.id)).toEqual([2]);
  });
});
