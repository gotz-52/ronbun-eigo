// 英会話ロールプレイと発音練習の教材（このアプリ用に独自に作成）
// 会話: lines = [話者('A'|'B'), 英語, 日本語]。B があなたの役。
export const DIALOGUES = [
  { id: 'd01', title: 'カフェで注文する', level: '日常', lines: [
    ['A', 'Hi, what can I get for you?', 'いらっしゃいませ、何にしますか？'],
    ['B', "Can I get a medium latte, please?", 'ラテのMサイズをお願いします。'],
    ['A', 'Sure. For here or to go?', 'かしこまりました。店内ですか、お持ち帰りですか？'],
    ['B', 'To go, please.', '持ち帰りでお願いします。'],
    ['A', 'Anything else?', 'ほかにご注文は？'],
    ['B', "No, that's all. Can I pay by card?", 'いえ、それで全部です。カードで払えますか？'],
    ['A', 'Of course. Just tap here.', 'もちろんです。こちらにタッチしてください。'],
  ] },
  { id: 'd02', title: '初対面の自己紹介', level: '日常', lines: [
    ['A', "Hi, I don't think we've met. I'm Alex.", 'こんにちは、初めましてですよね。アレックスです。'],
    ['B', "Nice to meet you, Alex. I'm Taro.", 'はじめまして、アレックス。太郎です。'],
    ['A', 'What do you do, Taro?', '太郎さんはお仕事は何を？'],
    ['B', "I'm a doctor. I work in emergency medicine.", '医師です。救急科で働いています。'],
    ['A', 'Wow, that must be intense.', 'わあ、大変そうですね。'],
    ['B', "It can be, but I really enjoy it. How about you?", '大変なこともありますが、とても楽しいです。あなたは？'],
    ['A', "I'm in marketing. Pretty different!", 'マーケティングです。だいぶ違いますね！'],
    ['B', "Sounds interesting. How long have you been in Japan?", '面白そうですね。日本に来てどれくらいですか？'],
  ] },
  { id: 'd03', title: 'ホテルのチェックイン', level: '旅行', lines: [
    ['A', 'Good evening. How can I help you?', 'こんばんは。ご用件をどうぞ。'],
    ['B', "Hi, I'd like to check in. I have a reservation under Sato.", 'チェックインをお願いします。佐藤で予約しています。'],
    ['A', 'Let me see... Yes, two nights, a double room.', '確認します…はい、2泊でダブルのお部屋ですね。'],
    ['B', 'That\'s right. Is breakfast included?', 'そうです。朝食は付いていますか？'],
    ['A', "Yes, it's served from seven to ten.", 'はい、7時から10時までです。'],
    ['B', 'Great. Could I get a late checkout on the last day?', 'よかった。最終日にレイトチェックアウトはできますか？'],
    ['A', 'I can offer noon at no extra charge.', '正午まででしたら追加料金なしで可能です。'],
    ['B', 'Perfect, thank you.', '完璧です、ありがとう。'],
  ] },
  { id: 'd04', title: '道をたずねる', level: '旅行', lines: [
    ['B', 'Excuse me, could you tell me how to get to the museum?', 'すみません、美術館への行き方を教えてもらえますか？'],
    ['A', 'Sure. Go straight for two blocks and turn left at the bank.', 'いいですよ。2ブロックまっすぐ行って、銀行で左です。'],
    ['B', 'Two blocks, then left at the bank. Is it far from there?', '2ブロック行って銀行で左ですね。そこから遠いですか？'],
    ['A', "No, it's about a five-minute walk. You can't miss it.", 'いいえ、歩いて5分くらいです。すぐ分かりますよ。'],
    ['B', 'Thank you so much.', 'どうもありがとうございます。'],
  ] },
  { id: 'd05', title: '同僚との雑談', level: '日常', lines: [
    ['A', 'How was your weekend?', '週末はどうだった？'],
    ['B', 'Pretty good. I went for a ride along the coast.', 'なかなかよかったよ。海沿いをツーリングしてきた。'],
    ['A', 'Nice! The weather was perfect for it.', 'いいね！天気もぴったりだったし。'],
    ['B', 'Yeah, it was. What did you get up to?', 'うん、そうだった。君は何してたの？'],
    ['A', 'Not much. I just caught up on sleep.', '大したことは。寝だめしてたよ。'],
    ['B', "Honestly, that sounds pretty good too after this week.", '正直、今週の後ならそれもいいね。'],
  ] },
  { id: 'd06', title: '予定の変更をお願いする', level: 'ビジネス', lines: [
    ['B', "Hi, it's Taro. Sorry, but something came up. Could we reschedule our meeting?", '太郎です。すみません、急用ができました。打ち合わせの日程を変更できますか？'],
    ['A', 'No problem. When works for you?', '大丈夫ですよ。いつがいいですか？'],
    ['B', 'Would Thursday afternoon be okay?', '木曜の午後はいかがですか？'],
    ['A', 'Thursday at three works for me.', '木曜の3時なら大丈夫です。'],
    ['B', "Great, I'll send you an updated invite. Sorry for the trouble.", 'よかった、招待を送り直します。お手数をおかけしました。'],
    ['A', 'Not at all. See you then.', 'いえいえ。ではその時に。'],
  ] },
  { id: 'd07', title: '救急外来：病歴聴取', level: '医療', lines: [
    ['B', "Hello, I'm Dr. Tanaka. What brings you in today?", '担当医の田中です。今日はどうされましたか？'],
    ['A', "I've had chest pain since this morning.", '今朝から胸が痛いんです。'],
    ['B', 'Can you describe the pain? Is it sharp, dull, or like pressure?', 'どんな痛みですか？鋭い、鈍い、圧迫されるような感じ？'],
    ['A', 'It feels like something heavy is sitting on my chest.', '何か重いものが胸に乗っているような感じです。'],
    ['B', 'Does the pain spread anywhere, like your arm or jaw?', '痛みは腕やあごなど、どこかに広がりますか？'],
    ['A', 'Yes, to my left arm.', 'はい、左腕に。'],
    ['B', 'Have you ever had anything like this before?', '以前にも同じようなことはありましたか？'],
    ['A', 'No, this is the first time.', 'いいえ、初めてです。'],
    ['B', "Okay. We're going to do an ECG right away.", '分かりました。すぐに心電図をとります。'],
  ] },
  { id: 'd08', title: '救急外来：検査と説明', level: '医療', lines: [
    ['B', 'Your blood test and CT scan are back.', '血液検査とCTの結果が出ました。'],
    ['A', 'Is it serious?', '深刻なんですか？'],
    ['B', "You have appendicitis. It's an inflammation of the appendix.", '虫垂炎です。虫垂に炎症が起きています。'],
    ['A', 'Do I need surgery?', '手術が必要ですか？'],
    ['B', "Most likely, yes. The surgeon will come and explain the details.", 'おそらく必要です。外科医が来て詳しく説明します。'],
    ['A', 'Can I eat or drink anything?', '何か食べたり飲んだりしてもいいですか？'],
    ['B', "Please don't eat or drink for now. We'll give you fluids through an IV.", '今は飲食しないでください。点滴で水分を入れます。'],
  ] },
  { id: 'd09', title: '意見を述べる（ディスカッション）', level: '上級', lines: [
    ['A', 'What do you think about remote work?', 'リモートワークについてどう思いますか？'],
    ['B', "Personally, I think it has more advantages than disadvantages.", '個人的には、欠点より利点の方が多いと思います。'],
    ['A', 'Could you elaborate on that?', 'もう少し詳しく説明してもらえますか？'],
    ['B', 'For one thing, it saves commuting time. For another, people can focus better at home.', 'まず、通勤時間が省けます。それに、家の方が集中できる人もいます。'],
    ['A', 'But some people feel isolated, right?', 'でも孤独を感じる人もいますよね？'],
    ['B', "That's a fair point. A hybrid model might be the best compromise.", 'もっともな指摘です。ハイブリッド型が一番の折衷案かもしれません。'],
  ] },
  { id: 'd10', title: '学会での質疑応答', level: '上級', lines: [
    ['A', 'Thank you for your presentation. I have a question about your sample size.', 'ご発表ありがとうございました。サンプルサイズについて質問があります。'],
    ['B', 'Sure, go ahead.', 'どうぞ。'],
    ['A', 'Do you think the study was large enough to detect a difference?', '差を検出するのに十分な規模だったとお考えですか？'],
    ['B', "That's a good question. Admittedly, the study may have been underpowered.", 'いいご質問です。確かに、検出力不足だった可能性はあります。'],
    ['A', 'Are you planning a larger study?', 'より大規模な研究を計画していますか？'],
    ['B', "Yes, we're planning a multicenter trial next year.", 'はい、来年に多施設共同試験を計画しています。'],
  ] },
];

// ミニマルペア: [語1, 語2, 注目する音]
export const PAIRS = [
  ['light', 'right', 'L / R'], ['lead', 'read', 'L / R'], ['collect', 'correct', 'L / R'], ['glass', 'grass', 'L / R'], ['fly', 'fry', 'L / R'], ['play', 'pray', 'L / R'], ['long', 'wrong', 'L / R'], ['lice', 'rice', 'L / R'],
  ['berry', 'very', 'B / V'], ['best', 'vest', 'B / V'], ['ban', 'van', 'B / V'], ['boat', 'vote', 'B / V'],
  ['think', 'sink', 'TH / S'], ['thick', 'sick', 'TH / S'], ['mouth', 'mouse', 'TH / S'], ['worth', 'worse', 'TH / S'],
  ['three', 'tree', 'TH / T'], ['thank', 'tank', 'TH / T'], ['they', 'day', 'TH / D'], ['then', 'den', 'TH / D'],
  ['hat', 'hut', 'æ / ʌ'], ['cap', 'cup', 'æ / ʌ'], ['bag', 'bug', 'æ / ʌ'], ['match', 'much', 'æ / ʌ'],
  ['ship', 'sheep', 'ɪ / iː'], ['live', 'leave', 'ɪ / iː'], ['fill', 'feel', 'ɪ / iː'], ['bit', 'beat', 'ɪ / iː'],
  ['walk', 'work', 'ɔː / ɜːr'], ['ward', 'word', 'ɔː / ɜːr'], ['heart', 'hurt', 'ɑːr / ɜːr'], ['far', 'fur', 'ɑːr / ɜːr'],
  ['fan', 'pan', 'F / P'], ['fast', 'past', 'F / P'], ['hold', 'fold', 'H / F'], ['who', 'two', 'H / T'],
  ['sea', 'she', 'S / SH'], ['sip', 'ship', 'S / SH'], ['seat', 'sheet', 'S / SH'], ['jeep', 'cheap', 'J / CH'],
  ['coat', 'caught', 'oʊ / ɔː'], ['low', 'law', 'oʊ / ɔː'], ['pull', 'pool', 'ʊ / uː'], ['full', 'fool', 'ʊ / uː'],
];

// 発音チェック用の文（音声認識で確認）
export const SHADOW = [
  'I would rather stay home tonight.', 'The results were statistically significant.', 'Could you speak a little more slowly?',
  'Three free throws through the hoop.', 'The weather is really lovely today.', 'Thank you for your thoughtful comments.',
  'We need to rule out pulmonary embolism.', 'I have a lot on my plate this week.', 'She sells seashells by the seashore.',
  'Red lorry, yellow lorry.', 'This is the third Thursday of the month.', 'Very well, I will leave the van here.',
];
