import { reddit } from '@devvit/web/server';

export const createPost = async () => {
  return await reddit.submitCustomPost({
    title: 'Relay Kiln — Fire your tile. Pass the pattern.',
  });
};
