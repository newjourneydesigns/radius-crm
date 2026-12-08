import { NextRequest, NextResponse } from 'next/server';
import { getRequestUserClient } from '../../../../lib/server-supabase';

const ALLOWED_FIELDS = ['frequency', 'day', 'time', 'meeting_start_date', 'ccb_group_id', 'ccb_profile_link'] as const;

export async function PATCH(request: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const auth = await getRequestUserClient(request);
  if (auth.response) return auth.response;
  const { supabase } = auth;

  try {
    const id = parseInt(params.id, 10);
    if (isNaN(id)) {
      return NextResponse.json({ error: 'Invalid leader id' }, { status: 400 });
    }

    const body = await request.json();
    const updates: Record<string, string | null> = {};

    for (const field of ALLOWED_FIELDS) {
      if (field in body) {
        updates[field] = body[field] || null;
      }
    }

    if (Object.keys(updates).length === 0) {
      return NextResponse.json({ error: 'No valid fields provided' }, { status: 400 });
    }

    const { data, error } = await supabase
      .from('circle_leaders')
      .update({ ...updates, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select('id, name, frequency, day, time, meeting_start_date, ccb_group_id, ccb_profile_link')
      .single();

    if (error) {
      console.error('Leader update error:', error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ leader: data }, { status: 200 });
  } catch (error) {
    console.error('Leader update API error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
