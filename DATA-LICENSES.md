# データの出典とライセンス

このアプリのコード以外のデータは、以下の出典にもとづく。

## 単語コース（public/courses.json）
- New General Service List 1.01（NGSL）、TOEIC Service List 1.1（TSL）、Business Service List 1.01（BSL）、New Academic Word List 1.0（NAWL）
  - 著作者: Charles Browne, Brent Culligan, Joseph Phillips
  - ライセンス: Creative Commons Attribution-ShareAlike 4.0 International（CC BY-SA 4.0） https://creativecommons.org/licenses/by-sa/4.0/
  - 入手元: R パッケージ word.lists（https://github.com/antdurrant/word.lists 、MIT）に含まれるデータ
  - 変更点: 語の抽出、BSL から TSL との重複を除去、和訳（EJDict）と発音記号（CMUdict）を付加。この改変物（courses.json のうち上記リスト由来の部分）は CC BY-SA 4.0 で提供する。
- 「上級語彙」コースの語の選定は本アプリ独自（scripts/advanced_words.txt）。
- 和訳: EJDict-hand（パブリックドメイン／CC0） https://github.com/kujirahand/EJDict
- 発音記号: CMU Pronouncing Dictionary 0.7b を IPA に変換したもの。以下はその著作権表示。

```
Copyright (C) 1993-2015 Carnegie Mellon University. All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions
are met:

1. Redistributions of source code must retain the above copyright
   notice, this list of conditions and the following disclaimer.
   The contents of this file are deemed to be source code.

2. Redistributions in binary form must reproduce the above copyright
   notice, this list of conditions and the following disclaimer in
   the documentation and/or other materials provided with the
   distribution.

This work was supported in part by funding from the Defense Advanced
Research Projects Agency, the Office of Naval Research and the National
Science Foundation of the United States of America, and by member
companies of the Carnegie Mellon Sphinx Speech Consortium. We acknowledge
the contributions of many volunteers to the expansion and improvement of
this dictionary.

THIS SOFTWARE IS PROVIDED BY CARNEGIE MELLON UNIVERSITY ``AS IS'' AND
ANY EXPRESSED OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO,
THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR
PURPOSE ARE DISCLAIMED.  IN NO EVENT SHALL CARNEGIE MELLON UNIVERSITY
NOR ITS EMPLOYEES BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL,
SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT
LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE,
DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY
THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
(INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.

========================================================================


NOTES  ;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;

[20080401] (air)  New dict file format introduced
- comments (like this section) are allowed
- file name is major version; vers/rev information is now in the header


;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;
```

## 辞書（public/dict.json）
- EJDict-hand（パブリックドメイン／CC0）

## 文法問題・イディオム・会話・発音の教材、学術表現・日常会話フレーズ
- 本アプリ用に作成したもの（src/grammar.js, src/idioms.js, src/speakdata.js, src/decks.js, src/phrases.js, src/medroots.js, src/erdata.js）。
