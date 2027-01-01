---
title: "How Reverse Shells Work and the Role of the PTY"
date: 2027-01-01
description: "This article explains why a PTY is allocated in a reverse shell connected through netcat, starting with how reverse shells work and the fundamentals of processes, standard input/output, shells, TTYs, and PTYs."
tags: ["Security", "Linux", "Shell"]
---

## Introduction

When you study security and use netcat and a reverse shell to operate a remote environment, you may come across the following command.

A reverse shell connected via netcat usually has no TTY allocated, which causes problems: some commands such as `su` do not work properly, and text editors and tab completion are unavailable.

To get the terminal features needed for interactive use, we allocate a PTY (pseudo terminal) and launch Bash in it.

```bash
python3 -c 'import pty; pty.spawn("/bin/bash")'
```

To understand why this command is necessary, this article explains how reverse shells work, along with related fundamentals such as shells and PTYs.

## What Is a Reverse Shell?

A **reverse shell** is a method in which the computer being operated initiates a connection to the computer operating it, making it possible to execute commands remotely. The name "reverse" comes from the fact that the connection is initiated in the opposite direction from a typical remote login.

### How It Differs from Normal Remote Access

When you log in to a server over SSH, the operating side connects to the operated side.

**Normal remote access (SSH)**

```mermaid
sequenceDiagram
    participant A as Your PC
    participant B as Remote server

    A->>B: Connection request
    B-->>A: Connection established and authenticated
    A->>B: Send command
    B-->>A: Execution result
```

With a reverse shell, the direction of the initial connection request is reversed.

**Reverse shell**

```mermaid
sequenceDiagram
    participant A as Operating PC
    participant B as Operated PC

    B->>A: Connection request
    A-->>B: Connection established
    A->>B: Send command
    B-->>A: Execution result
```

Comparing the two diagrams, only the direction in which the connection is initiated is reversed; the direction in which commands are sent is the same. In other words, **the direction in which a connection is initiated and the direction in which commands are sent are separate concepts**. This works because TCP, which is used for the communication, is bidirectional: both the side that initiated the connection and the side that accepted it can send and receive data.

### How It Differs from a Bind Shell

The counterpart to a reverse shell is a **bind shell**. In this method, the operating side initiates the connection.

| Item | Bind shell | Reverse shell |
| --- | --- | --- |
| Side that initiates the connection | Operating side | Operated side |
| Side that listens for the connection | Operated side | Operating side |
| Side that sends commands | Operating side | Operating side |
| Side that executes commands | Operated side | Operated side |
| Communication | Bidirectional | Bidirectional |

### Relationship with netcat

**netcat** is a tool for sending and receiving data over a network. A reverse shell, on the other hand, is not the name of a specific piece of software but a term for a communication method that enables remote operation. The concept of a reverse shell itself does not depend on any particular tool such as netcat or Python.

### Why It Comes Up in Security Studies

Attackers sometimes abuse reverse shells to remotely control computers they have compromised. Corporate networks may apply different restrictions to inbound traffic (from outside to inside) and outbound traffic (from inside to outside). Defenders therefore need to watch not only for connections from the outside but also for suspicious traffic originating from the inside.

## Questions About the pty.spawn Command Used with Reverse Shells

As mentioned in the Introduction, the `pty.spawn` command is used to gain the terminal features missing from a reverse shell connected via netcat. However, knowing this reason alone still leaves two questions.

1. **Commands such as `ls` can be executed and return results, so why do problems occur with `su`, text editors, and tab completion?**
2. **In a local terminal you don't need to run a command to allocate a PTY, so why is it necessary when connecting via netcat?**

The key to answering these questions is **the difference between "being able to execute commands" and "being able to operate interactively as a terminal."** These two rely on separate mechanisms. From here, we will look at those mechanisms in order.

## A Roadmap for Understanding PTYs

This roadmap is meant to help you understand the purpose of running the `pty.spawn` command shown in the previous section. Learning in the following order will connect the pieces of knowledge.

```mermaid
---
config:
  flowchart:
    minNodeWidth: 300
    wrappingWidth: 300
    rankSpacing: 25
    padding: 10
---
flowchart TD
    A["① What is a process?"]
    B["② Standard input, standard output, and standard error"]
    C["③ File descriptors"]
    D["④ Pipes and redirection"]
    E["⑤ What is a shell?"]
    F["⑥ What are terminals and TTYs?"]
    G["⑦ What is a PTY (pseudo terminal)?"]
    H["⑧ Python's pty module"]

    A --> B --> C --> D
    D --> E --> F --> G --> H
```

## How Commands Are Executed: Processes, Standard I/O, and Shells

### ① What Is a Process?

A **process** is a running program. A program is a set of instructions stored on disk, and when you run it, the OS creates a process. For example, when you run `python3`, the OS creates a process to run Python and allocates memory, CPU time, mechanisms for input and output, and so on.

```mermaid
flowchart TD
    OS["Linux OS"]
    OS --> A["Bash process"]
    OS --> B["Python process"]
    OS --> C["Node.js process"]
    B --> D["Memory"]
    B --> E["I/O"]
    B --> F["CPU time"]
```

Of these, this article focuses on "I/O."

### ② Standard Input, Standard Output, and Standard Error

A Linux process normally has three basic input/output streams.

| Name | Abbreviation | Role | Example of default connection |
| --- | --- | --- | --- |
| Standard input | stdin | Receives data | Terminal input via the keyboard |
| Standard output | stdout | Outputs execution results | Terminal screen |
| Standard error | stderr | Outputs errors and the like | Terminal screen |

Taking a Python process as an example, the flow looks like this.

```mermaid
flowchart LR
    A["Keyboard"] --> B["Terminal"]
    B -->|stdin| C["Python process"]
    C -->|stdout| D["Terminal screen"]
    C -->|stderr| D
```

### ③ File Descriptors

In Linux, the input and output destinations used by a process are managed as integers. These numbers are called **file descriptors (FDs)**. 0 is standard input, 1 is standard output, and 2 is standard error; 3 and above refer to things such as files and sockets (interfaces that programs use for communication).

```mermaid
flowchart LR
    subgraph P["Process"]
        A["FD 0"]
        B["FD 1"]
        C["FD 2"]
        D["FD 3"]
    end

    A --> E["Terminal input"]
    B --> F["Terminal output"]
    C --> F
    D --> G["Opened file"]
```

The important point is that **even for the same FD number, what it is connected to varies depending on the process and how it is run**.

### ④ Pipes and Redirection

Input and output are not always connected to a terminal. For example, using `>` for **redirection**, you can change the destination of standard output to a file.

```bash
echo "Hello" > output.txt
```

```mermaid
flowchart LR
    A["echo"] -->|stdout| B["output.txt"]
```

You can also use `|`, a **pipe**, to connect the standard output of one command to the standard input of another.

```bash
echo "Hello World" | wc -w
```

```mermaid
flowchart LR
    A["echo"] -->|stdout| B["Pipe"]
    B -->|stdin| C["wc -w"]
    C -->|stdout| D["Display 2 on the screen"]
```

Not a single character is typed into `wc` from the keyboard, yet it works correctly and displays `2`. This shows that being able to input data is different from a human being able to operate interactively through a terminal.

### ⑤ What Is a Shell?

A **shell** is a program that interprets and executes the commands a user enters. There are several, including sh, bash, zsh, and fish, and **Bash** is one of them. Bash, too, is just a program running on the OS.

### Being Able to Execute Commands Does Not Mean There Is a Terminal

`ls` is a program that retrieves directory information, writes the result to standard output, and exits. It requires no interaction with the user while running, so it works even without a terminal.

What you can and cannot tell from a successful `ls` can therefore be summarized as follows.

| What you can confirm | What you cannot confirm |
| --- | --- |
| Commands are being interpreted | Whether a terminal device exists |
| Programs can be executed | Whether terminal-specific features are available |
| Execution results are being received | Whether interactive programs work properly |

**The fact that `ls` works does not prove that terminal features are in place.**

## The Mechanisms Behind Terminal Features: TTY and PTY

### ⑥ Terminals and TTYs

A **terminal** handles text input and output, screen display, and window display. iTerm2 and GNOME Terminal are concrete examples, and they basically do not interpret command syntax.

**TTY (Teletypewriter)** is a general term for the terminal mechanism and terminal devices in Unix-like operating systems. It provides terminal-specific processing such as the following.

- **Echo**: Displays typed characters on the screen
- **Line-based input**: Handles input in units of lines
- **Signal generation from control characters**: Generates signals based on input such as Ctrl+C

A **signal** is a mechanism by which the OS notifies a process of an event.

### ⑦ PTY (Pseudo Terminal)

A **PTY (pseudo terminal)** implements the functionality of a physical terminal in software. It has two paired endpoints, called the master side and the slave side. The slave side is called a PTS, and `/dev/pts/0` is an example of a pseudo terminal device file.

The relationship is this: what is needed is the functionality of a TTY, and a PTY is a means of providing that functionality in software.

### Why Ctrl+C Stops a Program

Ctrl+C is a good illustration of what a terminal does.

```mermaid
flowchart TD
    A["Press Ctrl+C"]
    B["Control character 0x03 is generated"]
    C["The OS's TTY functionality recognizes it"]
    D["SIGINT is generated"]
    E["The foreground process is notified"]

    A --> B --> C --> D --> E
```

The Ctrl+C keystroke itself does not have the power to terminate a program. The program stops because the terminal interprets the control character `0x03` and sends a signal called `SIGINT` to the foreground process group. Without terminal functionality, `0x03` is just one byte of data.

### Division of Roles Between the Shell and the PTY

| Function | Shell (Bash) | PTY (pseudo terminal) |
| --- | --- | --- |
| Interpreting commands | ✅ | |
| Launching programs | ✅ | |
| Managing environment variables | ✅ | |
| Interpreting pipes and redirection | ✅ | |
| Managing terminal input modes | | ✅ |
| Managing terminal size | | ✅ |
| Generating signals from control characters | | ✅ |
| Job control | ✅ | ✅ |

**The shell interprets and executes commands, while the PTY provides input/output functionality as a terminal.** Because they are separate mechanisms, a running Bash does not necessarily mean that a PTY exists.

## Differences Between a Local Terminal and a netcat Connection

### Locally, the Terminal App Provides the PTY

The reason you don't need a command to set up a PTY locally is not that no PTY is being used. The terminal app sets one up automatically, so you simply never have occasion to notice it.

```mermaid
sequenceDiagram
    participant U as User
    participant T as Terminal app
    participant O as OS
    participant B as Bash

    U->>T: Launch the terminal
    T->>O: Request PTY creation
    O-->>T: Provide the PTY
    T->>O: Request shell launch
    O->>B: Launch connected to the terminal
    B-->>T: Display the prompt
    T-->>U: Ready for input
```

Bash is connected to a terminal from the moment it starts.

### TCP Only Carries a Sequence of Bytes

In contrast, the basic function of TCP, which is used for netcat connections, is to send and receive a sequence of bytes between computers while preserving order.

```mermaid
flowchart LR
    subgraph A["PC A"]
        P1["Application"]
        S1["Socket"]
        P1 <--> S1
    end

    subgraph B["PC B"]
        S2["Socket"]
        P2["Application"]
        S2 <--> P2
    end

    S1 <-->|TCP communication| S2
```

For example, the string `Hello` is carried as the data `48 65 6c 6c 6f`. It is the receiving application that decides what it means. TCP itself does not understand concepts such as terminal screen size, cursor position, process interruption, or job control.

In other words, the function of carrying characters and the function of giving those characters meaning as a terminal are different things. **A netcat connection has only the former, so terminal features are missing.**

### Checking the Difference with the tty Command

You can see the difference made by the connection destination locally, without using a network. First, run `tty` as is.

```bash
tty
```

```text
/dev/pts/0
```

Next, run it through a pipe.

```bash
echo "hello" | tty
```

```text
not a tty
```

The result changes even though it is the same command on the same computer, because standard input is connected to something different.

**When run normally**

```mermaid
flowchart LR
    A["Terminal"] --> B["PTY"]
    B -->|Standard input| C["tty command"]
```

**When using a pipe**

```mermaid
flowchart LR
    A["echo"] --> B["Pipe"]
    B -->|Standard input| C["tty command"]
```

Both can receive data, but the type of input/output destination differs from the OS's point of view. What determines whether something is a terminal is not whether it is local or remote, but **what the input and output are connected to**.

### Why SSH Feels Natural to Use

SSH also communicates over TCP. It still feels natural to use because it provides a protocol (a set of communication rules) designed for interactive remote login. SSH has features such as requesting terminal allocation, conveying the terminal type, and notifying of window size changes.

| Connection method | Terminal features |
| --- | --- |
| Local terminal | The terminal app automatically provides a PTY |
| SSH | The protocol includes terminal allocation requests and the like |
| netcat | Only carries a sequence of bytes over TCP, so they must be provided separately |

## The Purpose of Running python3 -c 'import pty; pty.spawn("/bin/bash")'

With what we have covered so far, we can answer the initial questions. The purpose of this command is **to create a pseudo terminal (PTY) to make up for the terminal features missing from a netcat connection, and to launch Bash inside it so that you can operate it interactively**.

It is not meant to make command execution possible. Commands can already be executed; what is missing is the functionality of a terminal.

### What the Command Means (Roadmap ⑧)

```bash
python3 -c 'import pty; pty.spawn("/bin/bash")'
```

| Part | Meaning |
| --- | --- |
| `python3` | Launches Python 3 |
| `-c` | Executes the argument string as Python code |
| `import pty` | Loads the standard module for working with pseudo terminals |
| `pty.spawn()` | Sets up a pseudo terminal and launches a child process |
| `/bin/bash` | The program to launch |

`pty.spawn()` is a function that connects the controlling terminal of a child process with the standard I/O of the current process. Here the child process is Bash, so the new Bash runs connected to the pseudo terminal.

## How to Tell Which Operations Need a PTY

### Operations That Only Output Results

Operations like the following only output results, so they basically do not need a PTY.

| Command | Description |
| --- | --- |
| `ls` | Outputs a list of files |
| `pwd` | Outputs the current directory |
| `whoami` | Outputs the username |
| `cat file.txt` | Outputs the contents of a file |
| `grep` | Searches for strings and outputs them |

### Operations That Control Screen Drawing or Key Input

Without a terminal, the following programs may not be usable as normal or may behave differently.

| Command | Why a terminal is involved |
| --- | --- |
| `vim` | Needs control over screen drawing and key input |
| `nano` | Needs interactive text editing |
| `top` | Needs real-time screen updates and key input |
| `less` | Needs interactive operations such as scrolling |

For example, `vim` uses features such as receiving key input one character at a time, moving the cursor, and getting the screen size.

### Password Input

Characters are not displayed while you type a password because the terminal's `ECHO` feature (displaying typed characters) is temporarily disabled.

Some programs also read passwords directly from `/dev/tty`, the controlling terminal, rather than from standard input. In this case, they may be unable to accept input if no controlling terminal exists.

### Ctrl+C and Ctrl+Z

Ctrl+C involves signal handling by the terminal, and Ctrl+Z involves job control. The flow for Ctrl+C is as follows.

```mermaid
flowchart TD
    A["Press Ctrl+C"] --> B["The terminal driver recognizes it as a special character"]
    B --> C["SIGINT is sent to the foreground process group"]
    C --> D["The running program normally terminates"]
```

Without a terminal, the step of recognizing it as a special character is missing, so it may not work as usual.

### Criteria for Deciding

When in doubt, consider **whether you are just getting a result or interacting with a running program**.

| Nature of the operation | Need for a PTY |
| --- | --- |
| Just executing a command and getting the result | Basically not needed |
| Interacting with a running program | May be needed |
| Controlling special keys, screen drawing, or input display | Terminal features are often needed |

## Summary

- A **reverse shell** is a method in which the operated side initiates the connection, making it possible to execute commands remotely.
- The **shell** interprets and executes commands, while the **PTY** provides input/output functionality as a terminal. Being able to execute commands does not necessarily mean that terminal features are in place.
- Locally, the terminal app automatically provides a PTY. TCP, on the other hand, only carries data, so a netcat connection needs terminal features to be provided separately.
- The purpose of running `python3 -c 'import pty; pty.spawn("/bin/bash")'` is **to set up a pseudo terminal for interactive use and launch Bash inside it**.
