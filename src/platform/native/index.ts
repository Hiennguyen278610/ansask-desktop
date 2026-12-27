import { checkImages, splitImage, validateImage } from './image';
import { Content, Editor } from './QuestionImage';
import { imagePrompt } from './prompt';

function layout(text: string) {
  if (splitImage(text)) {
    return { display: 'block', flexBasis: '100%', overflowWrap: 'anywhere' } as const;
  }
}

export const media = { checkImages, layout, validateImage, Content, Editor, imagePrompt };
