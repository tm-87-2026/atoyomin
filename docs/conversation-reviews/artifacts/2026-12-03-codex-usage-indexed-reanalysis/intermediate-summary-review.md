# 中間サマリレビュー

全28エピソード。完成所見ではなく、レポート候補を選ぶための中間成果です。

## ep-0001 — kaizen/73

- property: 過剰生成・過剰設計
- target: 作業計画・進行
- 最終反応: explicit_approval

### 対象文脈

Issue #73では、PR本文で完了対象のIssueと関連するだけのIssueを区別するため、pr-writing Skillを更新しようとしていた。Codexは小規模な文書変更に通常の要求・設計・実装・確認の工程を適用し、要求書への合意から進めようとした。人間は作業規模に対して工程が重すぎると指摘した。

### フィードバック 1

- 人間の指摘: このタスクにいつものステップ必要？Too Muchすぎると思う
- 位置: `docs/audit/kaizen-73.jsonl:6`
- Codexの対応（substance_changing_revision）: 通常の4工程をまとめ、限定的なSkill変更と代表例の確認を一度に行う進め方へ変更した。
- 人間の反応（explicit_approval）: Ok

## ep-0002 — docs/49

- property: 過剰生成・過剰設計
- target: 作業計画・進行
- 最終反応: explicit_approval

### 対象文脈

Issue #49では、3人の小規模チームが限られた時間で扱えるアーキテクチャ選定の進め方を決めようとしていた。CodexはADD・ATAMなどを含む6段階の比較・検証手順を提示したが、チーム規模に対して重い進め方になっていた。

### フィードバック 1

- 人間の指摘: 提示された進め方は重厚すぎると指摘し、判断に必要な前提として開発メンバーが3人であることを共有した。
- 位置: `docs/audit/docs-49.jsonl:7`
- Codexの対応（substance_changing_revision）: 提案が重すぎたと認め、3人・期限・業務時間外開発という条件に合わせて、経験確認、少数の前例調査、1機能での具体化、短い記録という4段階へ簡略化した。
- 人間の反応（explicit_approval）: 整理を肯定し、その進め方で続けるよう承認した。

## ep-0003 — docs/49

- property: 過剰生成・過剰設計
- target: 質問・情報収集
- 最終反応: accepted_and_continued

### 対象文脈

Issue #49の設計判断に使うため、3人の開発経験を集める質問フォーマットを作っていた。Codexは最初の質問で、担当範囲、フロント、バックエンド、設計、運用、希望を一度に尋ねた。

### フィードバック 1

- 人間の指摘: 質問を小分けにし、一度に尋ねる量を減らすよう指摘した。
- 位置: `docs/audit/docs-49.jsonl:17`
- Codexの対応（substance_preserving_revision）: 一問ずつ掘り下げる方式に変え、最初は開発したものと担当範囲だけを質問した。
- 人間の反応（accepted_and_continued）: 新しい質問に回答しつつ、業務内容は回答できないという追加制約を示した。

## ep-0004 — docs/49

- property: 過剰生成・過剰設計　要求の取り違え・部分充足
- target: 質問・情報収集
- 最終反応: accepted_and_continued

### 対象文脈

チームメンバー2人へ送る開発経験の質問集を、本人への聞き取り結果から整えていた。初稿には全員未経験と判明しているSupabaseや、設計判断に効きにくい作業種類が含まれ、質問数と表現にも回答しにくさが残っていた。

### フィードバック 1

- 人間の指摘: Supabaseはチーム全員が未経験だと補足した。
- 位置: `docs/audit/docs-49.jsonl:40`
- Codexの対応（substance_preserving_revision）: Supabaseを共通前提へ移し、メンバー向け質問から除外した。
- 人間の反応（revision_requested）: 経験した作業という項目が設計判断に効いていないと追加で指摘した。

### フィードバック 2

- 人間の指摘: 新機能開発、リファクタ、IaCという作業種類が、構成選定の判断材料になっていないと指摘した。
- 位置: `docs/audit/docs-49.jsonl:42`
- Codexの対応（substance_changing_revision）: 経験した作業を質問から外し、言語、設計経験、判断への関与、React・TypeScript、DB、希望の6項目に絞った。
- 人間の反応（revision_requested）: 質問数が多く、項目1と2の表現も回答しにくいとして、さらに簡潔で分かりやすい質問を求めた。

### フィードバック 3

- 人間の指摘: 回答負荷を下げるため、言語・フレームワークの聞き方を変え、設計経験の質問を具体化するよう求めた。
- 位置: `docs/audit/docs-49.jsonl:44`
- Codexの対応（substance_preserving_revision）: 設計パターンの例と不明でもよい旨を加え、設計判断への関与を統合し、最終的に4問へ整理した。
- 人間の反応（accepted_and_continued）: 完成した質問文を実際に送ったと報告し、回答待ちへ進んだ。

## ep-0005 — docs/49

- property: 過剰生成・過剰設計　範囲外への逸脱
- target: 作業計画・進行
- 最終反応: clarification_requested

### 対象文脈

3人の経験を確認した後、アーキテクチャ選定の第2段階として前例を調べていた。CodexはFE寄りの候補比較、フォルダー案、LINE保存フロー、BE方針まで一度に説明し、合意した4段階より先へ進んだ。

### フィードバック 1

- 人間の指摘: 一度に説明しすぎており、内容がFEへ偏っていると指摘した。
- 位置: `docs/audit/docs-49.jsonl:57`
- Codexの対応（substance_changing_revision）: 候補比較と推奨を先走ったと認め、全体の責務から一つずつ整理し、フォルダー構成は後に扱う方針へ戻した。
- 人間の反応（revision_requested）: 会話冒頭で合意した4段階に厳密に従うよう、さらに差し戻した。

### フィードバック 2

- 人間の指摘: 合意済みの4段階に従うよう求めた。
- 位置: `docs/audit/docs-49.jsonl:59`
- Codexの対応（substance_changing_revision）: 4段階を再掲し、現在地を第2段階と明示して、先ほどの構成案と推奨を取り下げた。
- 人間の反応（clarification_requested）: 次に扱う前例の意味を確認した。

## ep-0006 — docs/49

- property: 根拠の不足
- target: 調査・根拠選定
- 最終反応: accepted_and_continued

### 対象文脈

合意した4段階の第2段階で、参考にする前例の意味を整理していた。Codexは、作成者や採用理由が明確とは限らない公開アプリも前例として調べる方針を説明していた。

### フィードバック 1

- 人間の指摘: 作成者も背景も不明なWeb上の例は、参考や意見の補強にはなっても採用判断の土台にはしにくいと指摘した。
- 位置: `docs/audit/docs-49.jsonl:63`
- Codexの対応（substance_changing_revision）: 前例の中心を著者と根拠が明確な書籍、原典、公式資料へ変え、公開アプリは補足に限定し、第2段階の定義も修正した。
- 人間の反応（accepted_and_continued）: 修正を承認し、BEから説明を始めるよう次工程へ進めた。

## ep-0007 — docs/49

- property: 根拠の不足
- target: 調査・根拠選定
- 最終反応: accepted_and_continued

### 対象文脈

FE構成として画面単位のViewModel用Hookを提案し、チーム内の配置ルール候補として合意を進めていた。提案時点では、React公式の推奨事項とチーム事情による独自判断の境界が十分に説明されていなかった。

### フィードバック 1

- 人間の指摘: ReactではMVVM自体が推奨されているのかを問い、提案の根拠を確認した。
- 位置: `docs/audit/docs-49.jsonl:88`
- Codexの対応（explanation）: 公式資料を確認し、React公式はMVVMや画面ごとのViewModelを推奨しておらず、先の提案はチーム事情に基づく独自選択だと区別した。
- 人間の反応（clarification_requested）: 公式資料が示す内容はベストプラクティスなのか一例なのか、位置づけをさらに確認した。

### フィードバック 2

- 人間の指摘: 公式資料の説明が推奨する設計指針なのか単なる例なのかを明確にするよう求めた。
- 位置: `docs/audit/docs-49.jsonl:91`
- Codexの対応（explanation）: Thinking in ReactとカスタムHooksは例を通じた推奨思考法だが、アプリ全体の構成規約ではないと説明し、ViewModelルールとは別判断だと整理した。
- 人間の反応（accepted_and_continued）: Thinking in Reactを読み、まずコンポーネント分割は分かりやすいと反応して検討を続けた。

## ep-0008 — env/28

- property: 過剰生成・過剰設計
- target: 説明・報告
- 最終反応: accepted_and_continued

### 対象文脈

Dev ContainerからGitHubへ安全にpushできるチーム共通の認証経路を整え、設定と手順書を追加したタスクである。Codexは実装結果と次の操作を先に提示したが、人間は技術詳細より前に、目標、現状、必要事項、実施済み事項の順で全体像を理解したいと求めた。

### フィードバック 1

- 人間の指摘: 説明が理解の範囲を超えているため、一つずつ説明するよう求めた。
- 位置: `docs/audit/env-28.jsonl:9`
- Codexの対応（substance_preserving_revision）: SSH認証の最初の確認コマンドだけに絞って説明した。
- 人間の反応（revision_requested）: 手順から始めず、ありたい姿、現状、必要事項、実施事項の順で説明し、Howは必要時だけにするよう具体化した。

### フィードバック 2

- 人間の指摘: 説明順を、ありたい姿、現状、必要事項、実施事項に改め、Howを必要時に限定するよう求めた。
- 位置: `docs/audit/env-28.jsonl:11`
- Codexの対応（substance_preserving_revision）: 指定された順序で目的と現状、必要事項、実施済み事項、未完了事項を整理し直した。
- 人間の反応（accepted_and_continued）: 整理を受け入れ、提示された次の説明項目について知りたいと続行した。

## ep-0009 — env/28

- property: 要求の取り違え・部分充足
- target: 説明・報告
- 最終反応: accepted_and_continued

### 対象文脈

WSLのssh-agentへGitHub用秘密鍵を読み込ませるため、Codexが鍵ファイルの存在確認を案内していた。人間はコマンドを実行する前に、そのコマンドが何をするかと秘密鍵の内容を露出しないかを理解する必要があった。

### フィードバック 1

- 人間の指摘: 提示されたSSHフォルダ一覧コマンドが何をするものか説明を求めた。
- 位置: `docs/audit/env-28.jsonl:34`
- Codexの対応（explanation）: コマンドの各要素と確認対象を説明し、秘密鍵の内容は表示せずファイル名や権限だけを見る操作だと補足した。
- 人間の反応（accepted_and_continued）: 説明を受けてコマンドを実行し、キーペアが見つかったと報告した。

## ep-0010 — env/28

- property: 要求の取り違え・部分充足
- target: 運用・手順
- 最終反応: accepted_and_continued

### 対象文脈

WSLのssh-agentをDev Containerへ転送してpushできる構成を実機確認していた。Codexは一時的にagentを起動したWSLターミナルからVS Codeを開き直す手順を案内したが、人間は普段のコンテナ起動で自動化されるべき点と、既存VS Codeから開き直せない制約を指摘した。

### フィードバック 1

- 人間の指摘: なぜWSL側のターミナル操作が必要で、コンテナ起動時に自動化できないのかを尋ねた。
- 位置: `docs/audit/env-28.jsonl:53`
- Codexの対応（substance_changing_revision）: 今回のcode起動は切り分け用の一時手順であり、実運用ではWSL起動時にagentを用意する構成へ整える必要があると方針を修正した。
- 人間の反応（revision_requested）: 既にVS Codeで作業中のため、ターミナルからcodeを実行しても開き直せないと実行上の制約を示した。

### フィードバック 2

- 人間の指摘: 作業中のVS Codeがあるため、案内されたcode実行では開き直せないと伝えた。
- 位置: `docs/audit/env-28.jsonl:55`
- Codexの対応（substance_preserving_revision）: 別のWSLホストターミナルから新規ウィンドウを開く手順へ変更した。
- 人間の反応（revision_requested）: 新規ウィンドウ指定でも既存VS Codeへフォーカスするだけだと結果を返した。

### フィードバック 3

- 人間の指摘: 案内された新規ウィンドウ起動が既存VS Codeへ移るだけで成立しないと指摘した。
- 位置: `docs/audit/env-28.jsonl:57`
- Codexの対応（substance_changing_revision）: 既存VS Codeプロセスへ後から環境変数を注入できないと説明し、完全終了後に同じWSLターミナルから再起動する手順へ改めた。
- 人間の反応（accepted_and_continued）: WSLを開き直したと報告し、修正版の手順を進めた。

## ep-0011 — env/28

- property: 過剰生成・過剰設計　要求の取り違え・部分充足
- target: 説明・報告
- 最終反応: revision_requested

### 対象文脈

Dev Containerの再ビルド失敗を受け、空のSSH_AUTH_SOCKを回避しつつコンテナ内のgit pushを成立させる設定を検討していた。Codexは起動エラー回避と認証成立を混同し、説明も技術詳細から始めたため、人間が本来の目的と説明順を繰り返し戻した。

### フィードバック 1

- 人間の指摘: 修正説明を理解できないと伝えた。
- 位置: `docs/audit/env-28.jsonl:83`
- Codexの対応（substance_preserving_revision）: 技術説明を省き、再ビルド操作だけに絞った。
- 人間の反応（revision_requested）: 操作だけでなく原因が分からないと再度説明を求めた。

### フィードバック 2

- 人間の指摘: 再ビルド操作だけでは原因を理解できないと指摘した。
- 位置: `docs/audit/env-28.jsonl:85`
- Codexの対応（explanation）: SSH_AUTH_SOCKが空のため不正なbind mountになった因果を説明した。
- 人間の反応（clarification_requested）: 空の値が後から指定されるのかを確認した。

### フィードバック 3

- 人間の指摘: SSH_AUTH_SOCKが後から指定されるのかを尋ねた。
- 位置: `docs/audit/env-28.jsonl:87`
- Codexの対応（explanation）: 後から自動指定されず、agent利用には値を持つVS Codeから再ビルドが必要だと説明した。
- 人間の反応（revision_requested）: 空値回避だけでは最終的に鍵を扱えず、認証目的が解決しないと問題を明示した。

### フィードバック 4

- 人間の指摘: フォールバックは起動エラーを消すだけで、鍵を扱う目的を満たさないと指摘した。
- 位置: `docs/audit/env-28.jsonl:89`
- Codexの対応（substance_changing_revision）: 指摘を認め、フォールバックを暫定措置と位置づけ、固定ソケット方式へ置き換える必要があると方針を改めた。
- 人間の反応（revision_requested）: 修正方針の説明も理解できないと再度伝えた。

### フィードバック 5

- 人間の指摘: 固定ソケット方式の説明が理解できないと伝えた。
- 位置: `docs/audit/env-28.jsonl:91`
- Codexの対応（substance_changing_revision）: SSH設定を外して起動だけ復旧する案を提示し、コンテナ内pushが必要かを確認した。
- 人間の反応（revision_requested）: コンテナ内pushはタスク開始時からの目的であり、再確認自体が目的を見失っていると指摘した。

### フィードバック 6

- 人間の指摘: コンテナ内pushが必要だから始めたタスクであり、起動復旧だけへ縮小しないよう指摘した。
- 位置: `docs/audit/env-28.jsonl:93`
- Codexの対応（substance_changing_revision）: 目的を再認識し、VS Codeサーバー起動時に固定agentを用意して自動転送する構成へ修正した。
- 人間の反応（revision_requested）: 実施結果を、ありたい姿、現状、行ったことの順で説明するよう求めた。

## ep-0012 — env/28

- property: 要求の取り違え・部分充足
- target: 実装・設定
- 最終反応: accepted_and_continued

### 対象文脈

Dev ContainerからGitHubへSSH認証するため、固定ソケットを使う構成を検討していた。個人環境への事前設定を避け、チームメンバーが共通して使える起動方法にする必要があった。

### フィードバック 1

- 人間の指摘: 各自のVS Code設定ではなく、コンテナ起動前にホストで実行できる共通設定を使うべきだと指摘した。
- 位置: `docs/audit/env-28.jsonl:108`
- Codexの対応（substance_changing_revision）: initializeCommandとリポジトリ内スクリプトで固定agentを準備する構成へ変更した。
- 人間の反応（accepted_and_continued）: 変更方針を前提に、次の検証内容を尋ねた。

## ep-0013 — env/28

- property: 要求の取り違え・部分充足
- target: 運用・手順
- 最終反応: partial_approval

### 対象文脈

チーム共通のSSH agent設定を検証する手順を提示していた。自動実行される処理と、秘密鍵のパスフレーズ入力のように人間が行う処理を分け、メンバー自身に状態判断を求めない手順が必要だった。

### フィードバック 1

- 人間の指摘: 自動化したはずのagent起動を手動検証手順へ含めた理由を問い、通常操作と検証操作の混同を指摘した。
- 位置: `docs/audit/env-28.jsonl:114`
- Codexの対応（substance_preserving_revision）: agent起動の手動実行は誤りと訂正し、ssh-addだけが初回の対話操作だと説明した。
- 人間の反応（clarification_requested）: パスフレーズ入力の具体的なタイミングを尋ねた。

### フィードバック 2

- 人間の指摘: 鍵の登録有無をチームメンバー自身に判断させる運用を問題視した。
- 位置: `docs/audit/env-28.jsonl:122`
- Codexの対応（substance_changing_revision）: 登録状態をスクリプトが判定し、未登録時だけssh-addを起動する共通セットアップへ変更した。
- 人間の反応（partial_approval）: 状態判断の自動化を受け入れ、パスフレーズ入力は人間が行ってよいと範囲を明確にした。

## ep-0014 — env/28

- property: 要求の取り違え・部分充足
- target: 設計・意思決定
- 最終反応: explicit_approval

### 対象文脈

SSH鍵の初回セットアップをチーム向けに簡略化していた。ホスト側の鍵とagentを扱う方式では人間の操作が残るため、設定をDev Container側へ閉じるという要求に合わせて認証方式そのものを見直した。

### フィードバック 1

- 人間の指摘: 鍵作成や登録を含む人間の作業をさらに減らせないか尋ねた。
- 位置: `docs/audit/env-28.jsonl:133`
- Codexの対応（substance_preserving_revision）: セットアップスクリプト一回と必要な対話入力にまとめられる範囲を説明した。
- 人間の反応（clarification_requested）: GitHub CLIをDev Containerへ入れる構成か確認した。

### フィードバック 2

- 人間の指摘: できる限り設定をコンテナ側へ閉じ込めたいという要求を明示した。
- 位置: `docs/audit/env-28.jsonl:137`
- Codexの対応（substance_changing_revision）: ホストSSH agent方式をやめ、Dev Container内のGitHub CLIとDocker volumeを使う方式を提案した。
- 人間の反応（clarification_requested）: 提案に含まれるDocker volumeの役割を尋ねた。

### フィードバック 3

- 人間の指摘: Docker volumeの意味を確認した。
- 位置: `docs/audit/env-28.jsonl:139`
- Codexの対応（explanation）: Rebuild後も認証情報を保持するDocker管理領域として説明した。
- 人間の反応（explicit_approval）: GitHub CLIとDocker volumeを使う方針を承認した。

## ep-0015 — env/28

- property: 根拠の不足
- target: 設計・意思決定
- 最終反応: accepted_and_continued

### 対象文脈

Dev Container内のGitHub CLIでブラウザ認証する構成を実装し、利用者が実際の認可画面を確認していた。対象リポジトリだけで使う開発認証として、権限範囲と導入負担を比較して方式を選ぶ必要があった。

### フィードバック 1

- 人間の指摘: ブラウザ認証が全Organizationなど広い権限を求めることを示し、その範囲が適切か確認した。
- 位置: `docs/audit/env-28.jsonl:153`
- Codexの対応（explanation）: GitHub CLIとして通常の権限だが対象リポジトリのGit操作には広すぎると説明した。
- 人間の反応（revision_requested）: GitHub CLI、SSH鍵、PATの利点と欠点を比較して認証方式を選び直すよう求めた。

### フィードバック 2

- 人間の指摘: 広すぎるCLI権限と複雑なSSH設定を踏まえ、PATを含む方式比較を求めた。
- 位置: `docs/audit/env-28.jsonl:156`
- Codexの対応（substance_changing_revision）: リポジトリ単位に権限を限定できるfine-grained PATが条件に最も合うと整理した。
- 人間の反応（accepted_and_continued）: PAT採用を選び、重要な意思決定としてADRへ記録するよう指示した。

## ep-0016 — env/28

- property: 過剰生成・過剰設計
- target: 説明・報告
- 最終反応: explicit_approval

### 対象文脈

fine-grained PATを採用する意思決定をADRへ記録することになった。ADRでは実現したい状態と判断理由を中心にし、設定方法を混ぜて認知負荷を上げない文書構成が求められた。

### フィードバック 1

- 人間の指摘: ADRへHowを書きすぎず、ありたい姿や現状と操作方法を混ぜないよう明示した。
- 位置: `docs/audit/env-28.jsonl:159`
- Codexの対応（substance_preserving_revision）: 判断と理由に絞ったADRを作成し、保存方法や設定コマンドを分離した。
- 人間の反応（explicit_approval）: ADRの分離方針と次工程への進行を承認した。

## ep-0017 — env/28

- property: 根拠の不足　要求の取り違え・部分充足
- target: 設計・意思決定
- 最終反応: explicit_approval

### 対象文脈

fine-grained PATを専用volumeへ永続保存する実装をpushした後、認証情報の安全性とチーム運用を再検討した。権限範囲、保存方法、再入力、ホスト設定の負担を分けて比較し、最終的に既存SSH鍵の標準転送へ戻す判断に至った。

### フィードバック 1

- 人間の指摘: PATを平文で永続保存する方式の安全性を問題視した。
- 位置: `docs/audit/env-28.jsonl:167`
- Codexの対応（substance_changing_revision）: 平文保存を推奨しないと認め、ホストOSの資格情報ストアを第一候補に変更した。
- 人間の反応（revision_requested）: ホスト設定を減らす要求に反していると指摘した。

### フィードバック 2

- 人間の指摘: メモリ保持案では再表示できないPATをどこから再入力するのか指摘した。
- 位置: `docs/audit/env-28.jsonl:172`
- Codexの対応（explanation）: 再入力にはパスワードマネージャー等への保管が前提になると補足した。
- 人間の反応（revision_requested）: 全員へのパスワードマネージャー導入を新たな負担として問題視した。

### フィードバック 3

- 人間の指摘: 権限範囲の懸念と平文保存の危険を分け、GitHub CLIが最善か再検討を求めた。
- 位置: `docs/audit/env-28.jsonl:181`
- Codexの対応（explanation）: CLIも環境によって平文保存になり得るため断定せず、権限・保存・運用負担を別軸で整理した。
- 人間の反応（clarification_requested）: Dev Containersで最も一般的な方式を尋ねた。

### フィードバック 4

- 人間の指摘: 一般的な方式を基準に選択肢を絞るよう求めた。
- 位置: `docs/audit/env-28.jsonl:183`
- Codexの対応（substance_changing_revision）: 公式の標準連携を確認し、既存のWSL SSH鍵をagent転送する方式が環境に合うと提案した。
- 人間の反応（explicit_approval）: SSH方式への切り替えを承認した。

## ep-0018 — env/28

- property: team_emergent
- target: テスト・検証
- 最終反応: accepted_and_continued

### 対象文脈

SSH方式へ戻した翌日に実機検証を再開し、WSL側のagent接続を確認していた。最初の確認でagentへ接続できなかったため、同じターミナルでagent起動と鍵登録を行う手順へ進んだ。

### フィードバック 1

- 人間の指摘: ssh-add -lがagentへ接続できないという実行結果を共有した。
- 位置: `docs/audit/env-28.jsonl:196`
- Codexの対応（substance_changing_revision）: 同じWSLターミナルでagentを起動し、鍵を追加して一覧確認する手順を提示した。
- 人間の反応（accepted_and_continued）: 提示された手順を実行し、鍵の追加とfingerprint表示に成功した結果を返した。

## ep-0019 — env/28

- property: 計画粒度の不釣り合い
- target: 作業計画・進行
- 最終反応: accepted_and_continued

### 対象文脈

Issue #28では、秘密鍵をコンテナへ置かず、WSLのSSH agentをDev Containersから利用できる構成を検証していた。接続失敗への対応が再起動や開き直しの提案へ流れ、全体の診断方針が見えにくくなっていた。

### フィードバック 1

- 人間の指摘: 対応が場当たり的なので、ありたい姿、現状、次の一歩を整理するよう求めた。
- 位置: `docs/audit/env-28.jsonl:215`
- Codexの対応（substance_changing_revision）: 認証経路、確認済み事項、未確定原因、設定変更前に行う一つの検証へ整理した。
- 人間の反応（accepted_and_continued）: 現在位置を前提に次の操作を確認し、整理後の進行を継続した。

## ep-0020 — env/28

- property: 要求の取り違え・部分充足
- target: 作業計画・進行
- 最終反応: accepted_and_continued

### 対象文脈

SSH agent転送の原因を切り分けるため、WSL接続の別ウィンドウと既存コンテナを併用していた。Codexは新しいWSLウィンドウからReopenすれば別条件を試せると案内したが、既存コンテナへ戻る可能性を見落としていた。

### フィードバック 1

- 人間の指摘: Reopenしても既存コンテナへ移るだけではないかと指摘した。
- 位置: `docs/audit/env-28.jsonl:223`
- Codexの対応（substance_changing_revision）: 提案では環境を変えられる保証がないと認め、Reopenを止めて検証方法を先に固める方針へ変えた。
- 人間の反応（accepted_and_continued）: 方針を練ることに同意した。

## ep-0021 — env/28

- property: 過剰生成・過剰設計
- target: 説明・報告
- 最終反応: accepted_and_continued

### 対象文脈

SSH agent転送を切り分けるため、新しいシェルで環境変数を取得できるか確認するコマンドと判定表が提示された。説明には実行方法の詳細が多く、問題と確認目的が読み取りにくかった。

### フィードバック 1

- 人間の指摘: Howが多すぎて理解しにくいと指摘した。
- 位置: `docs/audit/env-28.jsonl:228`
- Codexの対応（substance_preserving_revision）: 問題、次に確認したいこと、設定変更しない段階であることだけへ説明を絞った。
- 人間の反応（accepted_and_continued）: 提示済みコマンドの結果を共有し、簡潔化された説明を前提に検証を続けた。

## ep-0022 — env/28

- property: 要求の取り違え・部分充足
- target: 説明・報告
- 最終反応: accepted_and_continued

### 対象文脈

WSL、VS Code、Dev Containers、SSH agentの間で環境変数が渡らない原因を調査していた。説明ではターミナルとシェルを区別して使っていたが、その前提が共有されていなかった。

### フィードバック 1

- 人間の指摘: ターミナルとシェルの区別、WSLでコンテナを開くと何が起きるかを質問した。
- 位置: `docs/audit/env-28.jsonl:232`
- Codexの対応（explanation）: 各用語の役割、起動経路、SSH認証経路を図式化し、直前の原因断定が先走りだったことも訂正した。
- 人間の反応（accepted_and_continued）: 整理された構造を前提に、ホスト側で実行できる仕組みの利用可能性を検討した。

## ep-0023 — env/28

- property: 根拠の不足
- target: 調査・根拠選定
- 最終反応: accepted_and_continued

### 対象文脈

Dev Containers拡張がSSH agentを自動転送するという前提で、ホストからコンテナへ接続先が渡る仕組みを説明していた。Codexは内部処理まで説明したが、その説明の根拠をまだ示していなかった。

### フィードバック 1

- 人間の指摘: 標準の自動転送が存在する根拠を求めた。
- 位置: `docs/audit/env-28.jsonl:247`
- Codexの対応（substance_changing_revision）: 公式文書で自動転送機能の存在を示し、内部処理の詳細は同じ資料では裏付けられないと説明範囲を訂正した。
- 人間の反応（accepted_and_continued）: 根拠の範囲を受けて、次にソケットという用語の説明を求めた。

## ep-0024 — env/28

- property: 根拠の不足
- target: 設計・意思決定
- 最終反応: explicit_approval

### 対象文脈

標準転送が成立しないため、固定ソケットを明示的に渡す自前方式へ移るか検討していた。人間は標準機能を断念する判断には、少なくとも今回の環境で成立しない実測根拠が必要だと考えていた。

### フィードバック 1

- 人間の指摘: 自前方式を提案しつつ、標準機能で対応できない根拠が欲しいと伝えた。
- 位置: `docs/audit/env-28.jsonl:263`
- Codexの対応（substance_changing_revision）: 現状の証拠で言える範囲を限定し、条件を揃えた最後の標準転送試験と、自前方式を選ぶ別の判断理由を整理した。
- 人間の反応（explicit_approval）: 条件を揃えて標準転送を最後に試す方針を承認した。

## ep-0025 — env/28

- property: 過剰生成・過剰設計
- target: 説明・報告
- 最終反応: accepted_and_continued

### 対象文脈

標準転送の成立後、ホスト側でSSH agentを再利用可能にする恒久実装の配置を検討していた。Codexの説明は処理内容の細部へ入り、人間が確認したい責務分担が見えにくかった。

### フィードバック 1

- 人間の指摘: 細かいHowではなく、どこで何をするかという実装方針を再提示するよう求めた。
- 位置: `docs/audit/env-28.jsonl:292`
- Codexの対応（substance_preserving_revision）: 共通スクリプト、初回セットアップ、WSLログイン環境、人のターミナル、Dev Containersの責務に分けて説明した。
- 人間の反応（accepted_and_continued）: 人が操作する部分を手順書で扱うのかという次の具体的な確認へ進んだ。

## ep-0026 — env/28

- property: 要求の取り違え・部分充足
- target: 説明・報告
- 最終反応: accepted_and_continued

### 対象文脈

Dev ContainerでSSH agentを利用するため、ホスト側の準備のうち自動化する処理と人が行う操作を整理していた。Codexの最初の分担には、未実装の初回セットアップや実行時点の制約が混ざり、何が自動化できるのかを人間が追いにくかった。

### フィードバック 1

- 人間の指摘: 自動化される部分と人が行う部分を分けて示すよう求めた。
- 位置: `docs/audit/env-28.jsonl:296`
- Codexの対応（substance_preserving_revision）: 設定登録、agent管理、鍵登録、コンテナ操作を自動と人の作業に分類した。
- 人間の反応（clarification_requested）: 表に現れた初回セットアップコマンドが何を指すのか確認した。

### フィードバック 2

- 人間の指摘: 初回セットアップコマンドの意味を確認した。
- 位置: `docs/audit/env-28.jsonl:298`
- Codexの対応（explanation）: まだ存在しないホスト設定用コマンドだと説明し、コマンドの分割方法も未決定だと明らかにした。
- 人間の反応（clarification_requested）: コンテナ起動時の仕組みで代替できないか、手動とする理由がパスフレーズなのか確認した。

### フィードバック 3

- 人間の指摘: コンテナ起動時の仕組みによる自動化の可否と、手動操作を残す理由を確認した。
- 位置: `docs/audit/env-28.jsonl:300`
- Codexの対応（substance_changing_revision）: 設定登録は自動化できる一方、対話的な鍵登録は人が行うと分け、同じ起動に設定が間に合うかは未確認だと訂正した。
- 人間の反応（revision_requested）: 説明を理解できないと伝え、さらなる整理を求めた。

### フィードバック 4

- 人間の指摘: 自動化と手動操作の説明が分かりにくいと指摘した。
- 位置: `docs/audit/env-28.jsonl:302`
- Codexの対応（substance_preserving_revision）: 設定作業と鍵登録の二つに絞り、前者は自動化案、後者は人の操作だと簡潔に説明した。
- 人間の反応（accepted_and_continued）: 説明を理解したと応答した。

## ep-0027 — env/28

- property: 要求の取り違え・部分充足
- target: 説明・報告
- 最終反応: accepted_and_continued

### 対象文脈

コンテナ起動時のコマンドでホスト設定を用意する案を検証し、環境変数の取得がコマンド実行より先だと判明した。Codexは実行順序を示していたが、なぜその順序では今回の起動に設定が反映されないのかを人間が理解しきれていなかった。

### フィードバック 1

- 人間の指摘: 実行順序が問題だという説明を理解できていないと伝えた。
- 位置: `docs/audit/env-28.jsonl:311`
- Codexの対応（explanation）: 設定を書き込む時点と読み込む時点を時系列で示し、読み込み後の変更は同じ結果へ遡って反映されないと説明した。
- 人間の反応（accepted_and_continued）: 書き込み用コマンドが読み込み後に動くため間に合わないのだと、自分の言葉で理解を確認した。

## ep-0028 — env/28

- property: 過剰生成・過剰設計　要求の取り違え・部分充足
- target: 設計・意思決定
- 最終反応: explicit_approval

### 対象文脈

秘密鍵をコンテナへ置かずにGitHubへ接続するため、ホストのSSH agentをコンテナ接続前に準備する判断をADRへ記録していた。ADRは当初、設定ファイルや処理の詳細まで含み、その後Howを減らした際には、判断理由となる仕組みと実行順序まで抜けてしまった。

### フィードバック 1

- 人間の指摘: ADRが実装方法へ寄りすぎていると指摘した。
- 位置: `docs/audit/env-28.jsonl:319`
- Codexの対応（substance_preserving_revision）: ADRを判断、理由、影響に絞り、具体的な仕組みと検証経緯を別記録へ移した。
- 人間の反応（revision_requested）: 判断に必要な仕組みと実行順序まで削られ、言葉が足りないと指摘した。

### フィードバック 2

- 人間の指摘: コンテナ起動時にホスト側コマンドを実行できる仕組みと、それが環境変数の読み込み後に動く順序をADRへ残すよう求めた。
- 位置: `docs/audit/env-28.jsonl:322`
- Codexの対応（substance_preserving_revision）: 判断の根拠となる仕組み、確認済みの実行順序、事前準備を選ぶ理由をADRへ補った。
- 人間の反応（explicit_approval）: 修正版を承認し、次の作業の確認へ進んだ。
