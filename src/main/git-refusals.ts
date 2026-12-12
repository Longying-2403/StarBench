// What is said where git is not run in a repository because of what lies in its `.git`
// (git-folder.ts, git-settings.ts): what it is and where, what git would do by it, and the way out.
//
// Each is said in two ways (`Explained` in git.ts). Paths and names come in as they are to be shown
// (`lineTold` in git.ts), since whoever made the repository chose them.
//
// The person is told to use a text editor, and not to run git there themselves until it is settled:
// git goes by all of this as soon as it is run, and looking at the state of the folder is enough.
//
// Nothing in this file depends on Electron.

import { ui } from '../shared/ui-text.ts'
import { MAX_FILE_BYTES } from './git-folder.ts'
import type { Amiss } from './git-folder.ts'
import type { Why } from './git-settings.ts'

/** In English, for a model that asked for what failed and for the log, and in the language of the app, for the person. */
export type Said = [english: string, told: string]

const notByHand = (): Said => [
  'Until that is done, do not run git there by hand either, not even git status: it would go by this. If it is not clear where this repository comes from, do not use it.',
  ui('处理好之前，先不要自己在这个仓库里运行 git（git status 也一样），git 会照着它做。不清楚这个仓库是从哪里来的话，就先不要用它。')
]

/** What is amiss in a `.git` folder, at `at`; in which line of it, where that is known. */
export function saidOfFolder(amiss: Amiss, at: string, line?: string): Said {
  const [byHand, byHandTold] = notByHand()
  switch (amiss) {
    case 'part':
      return [
        `Git was not run: ${at} is not there, is no folder, or lacks what makes it a repository (HEAD, objects and refs). Git would find another repository instead, such as one around this folder, and act on that one. Put back what is missing, and try again.`,
        ui('没有运行 git：{0} 不存在、不是文件夹，或者不完整（里面要有 HEAD、objects 和 refs）。git 这时会去找别的仓库，例如外层的仓库，去动那个仓库。把缺少的内容恢复好，再试一次。', at)
      ]
    case 'commondir':
      return [
        `Git was not run: ${at} would have git use the settings and the files of another repository, where it was not allowed. The .git folder of an ordinary repository has no such file. Give it another name, and try again. ${byHand}`,
        ui('没有运行 git：{0} 这个文件会让 git 改用另一个仓库的设置和内容，而你没有允许在那个仓库里运行 git。普通仓库的 .git 里没有这个文件。把它改名，再试一次。{1}', at, byHandTold)
      ]
    case 'alternates':
      return [
        `Git was not run: some of what this repository holds is kept in another one, where git was not allowed (${at} names it). git clone --shared and --reference make such repositories. Where the user knows both repositories, they can open a terminal in the folder of this one, copy everything over (git repack -a -d), give the file another name once that went well, and try again. Where they do not, they should not run git there.`,
        ui('没有运行 git：这个仓库有一部分内容存在另一个仓库里（由 {0} 指定），而你没有允许在那个仓库里运行 git。用 git clone --shared 或 --reference 克隆就会这样。两个仓库你都清楚来历的话，在这个仓库的文件夹里打开终端，运行 git repack -a -d 把内容复制过来，确认没有报错后把上面那个文件改名，再试一次。不清楚来历的话，不要在里面运行 git。', at)
      ]
    case 'record':
      return [
        `Git was not run: ${at}, where git keeps what it has to know of a worktree, is not complete, or does not belong to this repository. Git would use another repository by it, or settings that nobody looked at. If another program is just making a worktree, wait until it is done and try again. Otherwise move that folder out of .git, and try again. The files of the worktree it is of stay, and so does its git branch, but StarBench can use neither that worktree nor delete its conversation then. To delete the conversation, copy the files that are still needed, delete the folder of that worktree by hand, and then delete the conversation in StarBench, which asks first where its git branch holds commits that are not merged. ${byHand}`,
        ui('没有运行 git：{0} 是 git 给一个 worktree 保存的记录，它不完整，或者不属于这个仓库。照着它，git 会用到别的仓库，或者没有检查过的设置。如果有别的程序正在建 worktree，等它完成再试一次。不是的话，把这个文件夹移到 .git 外面再试。对应的那个 worktree，里面的文件和它的 git 分支都还在，但应用用不了它，也删不掉在里面进行的会话。要删除那个会话，先把还需要的文件复制出来，自己删除那个 worktree 的文件夹，再在应用里删除会话。已经提交到它的 git 分支上的改动不受影响，还没合并的话，删除会话时会先问你。{1}', at, byHandTold)
      ]
    case 'link':
      return [
        `Git was not run: ${at} is a link. Git makes none there, and goes by way of it as it writes and deletes, so files outside of the repository could be changed or deleted. Delete the link alone and nothing it leads to, and try again. What is still needed of what it leads to can then be copied to its place. ${byHand}`,
        ui('没有运行 git：{0} 是一个链接。git 自己不会在这里建链接，而它写入和删除文件时会顺着链接走，可能改动或删除仓库外面的文件。只删链接本身、不要删它指向的内容，再试一次。那边的内容如果还要用，删掉链接之后再复制到这个位置。{1}', at, byHandTold)
      ]
    case 'away':
      return [
        `Git was not run: the way to ${at} goes through a link to another computer, or through one that leads where it cannot be told, and git would go there. Have the link lead to a place on this computer, or delete the link alone and nothing it leads to, and try again. ${byHand}`,
        ui('没有运行 git：去 {0} 的路上有一个链接，指向别的电脑，或者看不出指向哪里，而 git 会照着它过去。让这个链接指向这台电脑上的位置，或者只删链接本身、不要删它指向的内容，再试一次。{1}', at, byHandTold)
      ]
    case 'name':
      return [
        `Git was not run: the name of ${at} is no text, so what it is cannot be told. By the name it is shown by, something else can be found. Git gives nothing in .git such a name. Move it out of .git, and try again.`,
        ui('没有运行 git：{0} 的名字里有不是文字的内容，所以看不出它是什么，按这里显示的名字找到的可能是另一个文件。git 不会给 .git 里的东西起这样的名字。把它移到 .git 外面，再试一次。', at)
      ]
    case 'no-file':
      return [
        `Git was not run: ${at} has to be a file, and is none. Move it away, and try again.`,
        ui('没有运行 git：{0} 应该是一个文件，现在却不是（例如是文件夹）。把它移走，再试一次。', at)
      ]
    case 'large':
      return [
        `Git was not run: ${at} is larger than ${MAX_FILE_BYTES / 1024 / 1024} MB, and is not looked through. Such a file has a few lines. Take out what is not needed with a text editor, and try again.`,
        ui('没有运行 git：{0} 太大了（超过 {1} MB），应用不检查这么大的文件。这种文件一般只有几行。用文本编辑器删掉不需要的内容，再试一次。', at, MAX_FILE_BYTES / 1024 / 1024)
      ]
    case 'long':
      return [
        `Git was not run: there is too much in the settings of this repository (${at}) for git to list them: their names are too long, or there are too many. Take out what is not needed with a text editor, and try again.`,
        ui('没有运行 git：这个仓库的设置文件（{0}）里的内容太大了，名字太长或者设置太多，没法让 git 全部列出来。用文本编辑器删掉不需要的内容，再试一次。', at)
      ]
    case 'many':
      return [
        `Git was not run: the links in the .git folder of this repository lead to more folders than can be looked through (one of them is ${at}). Have them lead only to what belongs to this repository, or delete the links alone and nothing they lead to, and try again. ${byHand}`,
        ui('没有运行 git：这个仓库的 .git 里有链接，它们指向的文件夹太多，应用没法全部检查（其中一个是 {0}）。让链接只指向属于这个仓库的内容，或者只删链接本身、不要删它们指向的内容，再试一次。{1}', at, byHandTold)
      ]
    case 'broken':
      return [
        `Git was not run: the settings of this repository (${at}) cannot be read by git${line ? `, because of line ${line}` : ''}. Put that right with a text editor, and try again.`,
        ui('没有运行 git：这个仓库的设置文件（{0}）{1}写得不对，git 读不了。用文本编辑器改好，再试一次。', at, line ? ui('第 {0} 行', line) : ui('有的地方'))
      ]
    case 'unread':
      return [
        `Git was not run: ${at} cannot be read right now. Another program may be using it. Try again later. If it stays so, see whether you are allowed to read it.`,
        ui('暂时读不到 {0}，所以没有运行 git。可能有别的程序正在使用它，稍后再试一次。如果一直这样，看看你有没有读取它的权限。', at)
      ]
    case 'changing':
      return [
        `Git was not run: what is in ${at} kept changing, and was another each time that it had been looked through. Another program may be at work in this repository. Wait until that is done, and try again.`,
        ui('没有运行 git：{0} 里的内容一直在变，每次检查完又变了，可能有别的程序正在这个仓库里工作。等它做完，再试一次。', at)
      ]
    case 'path':
      return [
        `Git was not run: a name in ${at} ends with a dot or a blank. Windows takes that for the name without it, so git would use another folder than this one. Give it another name, and try again.`,
        ui('没有运行 git：{0} 里有名字以点或空格结尾。Windows 会把它当成去掉之后的名字，git 用的就会是另一个文件夹。给它改个名字，再试一次。', at)
      ]
    case 'graphs':
      return [
        `Git was not run: ${at} would have git read files in other places. It only makes git faster, and can be deleted. Delete it, and try again. ${byHand}`,
        ui('没有运行 git：{0} 会让 git 去读别处的文件。这个文件只是用来加快速度的，可以删掉。删掉以后，再试一次。{1}', at, byHandTold)
      ]
    case 'tables':
      return [
        `Git was not run: ${at}, which lists the files that git keeps the branches in, would have git read files in other places. Put it back as it was, for example from a backup, and try again. ${byHand}`,
        ui('没有运行 git：{0} 列出 git 把分支保存在哪些文件里，而照着它，git 会去读别处的文件。把它恢复成原来的内容（例如用备份），再试一次。{1}', at, byHandTold)
      ]
  }
}

/** An index that tells of something elsewhere, by this name, or one that git cannot read. */
export function saidOfIndex(at: string, name?: string): Said {
  const [why, whyTold] =
    name === undefined
      ? ['git cannot read it. It may be damaged.', ui('git 读不了这个文件，它可能坏了。')]
      : [`one of the names in it is not that of a file in the folder: ${name}. Git would look wherever that leads. It may also be damaged.`, ui('里面有一个名字不是这个文件夹里的文件：{0}。git 会照着它去看别处。也可能是这个文件坏了。', name)]
  return [
    `Git was not run: ${at} is an index, where git keeps what it knows of the files in a folder, and ${why} Move it out of .git, keep it, and try again. The files themselves stay as they are, though all of them are told as changed then. Nothing is committed or merged there until there is a new index, and StarBench says how to make one once nothing else is amiss. ${notByHand()[0]}`,
    ui('没有运行 git：{0} 是 git 的索引，记着文件夹里有哪些文件。{1}把它移到 .git 外面（先留着，不要删），再试一次。文件本身不受影响，只是会显示成全都有改动。重新建好索引之前，应用不会提交或合并；等其他问题都没有了，提交或合并时，应用会告诉你怎么重新建。{2}', at, whyTold, notByHand()[1])
  ]
}

/** An index with a folder in it, by this name, of which nobody can tell which one git goes to (`foldersTold`). */
export function saidOfCoding(at: string, name: string): Said {
  return [
    `Git was not run: ${at} is an index, where git keeps what it knows of the files in a folder, and the name of a folder in it is not in UTF-8: ${name}. Names in GBK in old repositories are like that. Git for Windows makes another name of such a one, so it cannot be told which folder it goes to. Where the user knows where this repository comes from, they can give such folders names in UTF-8 with git, commit that, and try again. To delete the conversation of a worktree, copy the files that are still needed, delete the folder of that worktree by hand, and then delete the conversation in StarBench, which asks first where its git branch holds commits that are not merged. Where they do not know where the repository comes from, they should not run git there.`,
    ui('没有运行 git：{0} 是 git 的索引，记着文件夹里有哪些文件。里面有一个文件夹的名字不是 UTF-8：{1}。旧仓库里的 GBK 名字就是这样。Windows 上的 git 会把它换成别的名字，应用看不出它会去哪个文件夹。清楚这个仓库来历的话，用 git 把这样的文件夹改成 UTF-8 的名字并提交，再试一次。要删除一个 worktree 的会话，先把还需要的文件复制出来，自己删除那个 worktree 的文件夹，再在应用里删除会话。已经提交到它的 git 分支上的改动不受影响，还没合并的话，删除会话时会先问你。不清楚来历的话，不要在里面运行 git。', at, name)
  ]
}

/** A git that cannot be asked what has to be known of it first. */
export function saidOfOld(): Said {
  return [
    'Git was not run: this version of git is too old to be asked what is in an index, which has to be looked through first. Install a newer version of Git (2.35 or later), start StarBench again, and try again.',
    ui('没有运行 git：应用要先检查索引里的内容，而这个版本的 git 太旧，查不了。安装新版的 Git（2.35 或更新的版本），重新启动应用，再试一次。')
  ]
}

/** More settings to set aside than a command can be given. */
export function saidOfMany(at: string): Said {
  return [
    `Git was not run: the settings of this repository (${at}) name more programs (filters, merge drivers) than can be set aside. Take out those that nobody needs with a text editor, and try again. ${notByHand()[0]}`,
    ui('没有运行 git：这个仓库的设置文件（{0}）里写的程序（过滤器、合并驱动）太多，应用没法全部换掉。用文本编辑器删掉不需要的，再试一次。{1}', at, notByHand()[1])
  ]
}

/** The same, where git goes by a setting although it was set aside. */
const reasons = (): Readonly<Record<Exclude<Why, 'filter'> | 'counts', Said>> => ({
  program: ['Git runs the program it names.', ui('它会让 git 运行设置里写的程序。')],
  'lfs-program': ['Git LFS runs the program it names.', ui('它会让 Git LFS 运行设置里写的程序。')],
  include: ['It has git read another file with settings, which StarBench does not look at.', ui('它会让 git 再去读另一个设置文件，而应用不检查那个文件。')],
  elsewhere: ['It has git, or Git LFS, work with files in another place.', ui('它会让 git 或 Git LFS 去读写别处的文件。')],
  address: ['It puts another address in the place of the one that StarBench gives to keep Git LFS off the network.', ui('应用会给 Git LFS 一个连不上的地址，让它不联网，而这一项会把它换成别的地址。')],
  opens: ['It takes away what keeps git from running the programs of this repository.', ui('它会去掉应用给 git 加的限制，git 就会运行这个仓库自己的程序。')],
  name: ['Git runs the program it names, and StarBench cannot put another in its place: its name holds characters that cannot be given to git.', ui('它会让 git 运行设置里写的程序，而它的名字里有特殊字符，应用没法把它换掉。')],
  away: ['Git, or a program that it starts, reads the file that it names. That file is on another computer, or where it is cannot be told. It can name one on this computer by its whole path instead.', ui('git 或者它启动的程序会去读这里写的文件，而那个文件在别的电脑上，或者看不出在哪里。可以改成这台电脑上的文件，写完整路径。')],
  inside: [
    'Git, or a program that it starts, reads the file that it names. That is named from the folder of the repository, or lies in there, or the way to it goes through there. While git is at work, something else can come to lie in its place, such as a link to another computer. If the file is still needed, move it out of the repository, and name it here by its whole path, or from the folder of the user (~/…), without going through the repository.',
    ui('git 或者它启动的程序会去读这里写的文件。这里写的是相对路径，或者文件在仓库的文件夹里面，或者要经过那里才能找到，而 git 运行的时候，那里可能换成别的内容，例如指向别的电脑的链接。还要用这个文件的话，把它移到仓库外面，这里改写完整路径，或者以 ~/ 开头的路径。')
  ],
  format: ['Git knows no such way to sign. It can be openpgp, x509 or ssh, in small letters.', ui('git 没有这种签名方式，只能写 openpgp、x509 或 ssh，而且都要小写。')],
  weakens: [
    'The user has a filter by that name of their own, without this. With it, git may not run their filter any more, and files would be committed as they are: in plain text, where the filter is there to encrypt them.',
    ui('你自己的设置里有同名的过滤器，但没有这一项。加上这一项，git 可能就不再运行你的过滤器，文件会原样提交；如果过滤器是用来加密的，提交的就会是明文。')
  ],
  attributes: [
    'It has git take the attributes of files from a commit, and not from the files that are there (.gitattributes). A filter may not be used for a file that it is meant for then, and that would be committed as it is: in plain text, where the filter is there to encrypt it.',
    ui('它会让 git 从某个提交里读文件的属性，不看文件夹里现在的 .gitattributes。这样，本来要用过滤器的文件可能就不用了，会原样提交；如果过滤器是用来加密的，提交的就会是明文。')
  ],
  merge: ['It has git merge in another way than StarBench goes by, and changes could be lost.', ui('它会改变 git 的合并方式，和应用的做法不一样，可能会丢掉改动。')],
  hidden: ['Git LFS reads settings line by line, so this is another setting to it, or holds another one, which can be anything.', ui('Git LFS 会一行一行地读设置，所以在它看来，这里是另一个设置，或者夹带了另一个设置，而那可以是任何内容。')],
  counts: ['StarBench gave git another value for it, and git goes by this one all the same.', ui('应用给 git 指定了别的值，但 git 仍然会用这里写的。')],
  unknown: ['It is none of those that StarBench knows to be harmless: it can have git run programs, or read and write files elsewhere.', ui('它不在应用确认过没有问题的设置里，有可能让 git 运行程序，或者读写别处的文件。')]
})

/**
 * A filter that a repository brings along, and that the person has not got. There are many
 * repositories that need theirs. So nobody is told to take it out, after which their files would be
 * committed as they are, unless they know that nothing needs it. Nor are they told not to run git,
 * where they know where the repository comes from. Nothing here can be put right for good, so they
 * are told how a worktree and its conversation can still go.
 */
function saidOfFilter(key: string, at: string): Said {
  return [
    `Git was not run: ${key} is among the settings of this repository (${at}). It is a filter that the repository brings along, and the user has none by that name of their own, so StarBench does not run it. Without it, the files that it is for would be committed as they are: in plain text, where it is there to encrypt them. So git is not run in this repository, and worktrees cannot be used there. If it is there for a tool that the user installed themselves, that tool can be set up for all repositories (globally) instead. Then they can try again. They must not copy the commands that stand here into their own settings. Only where they are sure that no file needs the filter, it can be taken out of that file. To delete the conversation of a worktree, they can copy the files that are still needed, delete the folder of that worktree by hand, and then delete the conversation. Its git branch stays in the repository. If it is not clear where this repository comes from, do not use it, and do not run git there by hand either, not even git status: it would run this.`,
    ui('没有运行 git：这个仓库的设置文件（{0}）里有 {1}。这是仓库自带的过滤器，而你自己的设置里没有同名的，所以应用不会运行它。不用它的话，要由它处理的文件会原样提交；如果它是用来加密的，提交的就会是明文。所以应用不在这个仓库里运行 git，也不能用 worktree。如果它来自你自己安装的工具，可以改用那个工具的全局安装方式，再试一次；不要把这里写的命令抄到你自己的设置里。只有确定没有文件还需要它，才可以从这个文件里删掉它。要删除 worktree 的会话，先把还需要的文件复制出来，自己删除 worktree 的文件夹，再删除会话；它的 git 分支会留在仓库里。不清楚这个仓库是从哪里来的话，就先不要用它，也不要自己在里面运行 git（git status 也一样），git 会运行它。', at, key)
  ]
}

/** A setting that git is not run with: its name, and the file it stands in. */
export function saidOfSetting(key: string, at: string, why: Why | 'counts'): Said {
  if (why === 'filter') return saidOfFilter(key, at)
  const [reason, reasonTold] = reasons()[why]
  // Tools can be set up for all repositories, in the person's own settings, which are used. Nobody
  // is told to copy anything there: a repository could have them do so with a program of its own.
  const tool = why === 'program' || why === 'lfs-program' || why === 'name'
  // One that is only written wrong does nothing.
  const [byHand, byHandTold] = why === 'format' ? ['', ''] : notByHand()
  return [
    `Git was not run: ${key} is among the settings of this repository (${at}). ${reason} If nobody needs it, take it out of that file with a text editor, and try again.${tool ? ' If it is there for a tool that the user installed themselves, that tool can be set up for all repositories (globally) instead.' : ''} ${byHand}`.trimEnd(),
    ui('没有运行 git：这个仓库的设置文件（{0}）里有 {1}。{2}不需要它的话，用文本编辑器把它从这个文件里删掉，再试一次。{3}{4}', at, key, reasonTold, tool ? ui('如果它来自你自己安装的工具，就改用那个工具的全局安装方式。') : '', byHandTold).trimEnd()
  ]
}

/**
 * Git itself takes a folder for no repository, or for no worktree, where `record` is what git keeps
 * of it. It says so as well where it could not open a file that another program had open just
 * then, and nothing here can tell that from a part that is missing: so it is named among what it
 * can be, and trying again comes first.
 */
export function saidOfNone(folder: string, record?: string): Said {
  if (record !== undefined) {
    return [
      `Git does not take ${folder} for a worktree: what git keeps of it in the repository (${record}) is not there, or is not complete, or another program has a file of it open just now. Try again in a moment first. If it stays so and it was moved away, the worktree works again once that is back. If the worktree is not needed any more, copy the files that still are, delete its folder by hand, and then delete its conversation in StarBench, which asks first where its git branch holds commits that are not merged. StarBench does not let git look for another repository instead, so nothing was done.`,
      ui('git 没有把 {0} 当作一个 worktree：仓库里给它保存的记录（{1}）不见了、不完整，或者里面有文件暂时被别的程序占用。先稍后再试一次。还是这样的话：如果是移走了，放回去就能恢复；如果不再需要这个 worktree，先把还需要的文件复制出来，自己删除它的文件夹，再在应用里删除它的会话。已经提交到它的 git 分支上的改动不受影响，还没合并的话，删除会话时会先问你。应用不让 git 再去找别的仓库，所以这一步什么都没做。', folder, record)
    ]
  }
  return [
    `Git does not take ${folder} for a repository of its own: the .git in it is not complete, or is damaged, or another program has a file of it open just now. StarBench does not let git look for another repository instead, so nothing was done. Try again in a moment. If it stays so, look at what that .git holds.`,
    ui('git 没有把 {0} 当作一个仓库：里面的 .git 不完整、已经损坏，或者里面有文件暂时被别的程序占用。应用不让 git 再去找别的仓库，所以这一步什么都没做。稍后再试一次；还是这样的话，再检查这个 .git。', folder)
  ]
}

/** What git keeps of a worktree, at `record`, says that it lies on another computer than the repository, or where it cannot be told: at `place`. */
export function saidOfAway(record: string, place: string): Said {
  return [
    `Git was not run: a record of a worktree of this repository (${record}) says that the worktree is on another computer, or it cannot be told where it is: ${place}. Git looks at whether each worktree is still there, and would connect to that computer. To use this repository in StarBench, move the folder of that record out of .git, and try again. While it is away, git does not work in that worktree, and once it is put back, it does again. Where it is not clear where the record comes from, do not run git in this repository by hand either: it can connect there as well.`,
    ui('没有运行 git：这个仓库有一条 worktree 记录（{0}），里面写的位置在别的电脑上，或者看不出在哪里：{1}。git 会去看每个 worktree 还在不在，也就会连接那台电脑。想在应用里用这个仓库，先把这条记录的文件夹移到 .git 外面，再试一次。移走以后，那个 worktree 就不能用 git，把记录放回原处就能恢复。不清楚这条记录是怎么来的话，也不要自己在这个仓库里运行 git，git 一样可能去连接那台电脑。', record, place)
  ]
}

/** Something that git needs has not been downloaded yet. */
export function saidOfMissing(): Said {
  return [
    'This could not be finished. The repository is a partial clone (git clone --filter), and something that is needed for this has not been downloaded yet. The git that StarBench runs does not use the network. Where the user knows where the repository comes from, they can open a terminal in its folder, download everything (git fetch --refetch --no-filter, which can be a lot), and try again.',
    ui('这一步没有完成。这个仓库是部分克隆（git clone --filter），要用到的一些内容还没有下载，而应用运行的 git 不联网。清楚这个仓库来历的话，在它的文件夹里打开终端，运行 git fetch --refetch --no-filter 把内容全部下载下来（可能很大），再试一次。')
  ]
}
